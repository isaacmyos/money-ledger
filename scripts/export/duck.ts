// Parquet and etd.duckdb, from the gzipped CSVs the extractors wrote. DuckDB reads each CSV with
// the table's own column types (no type guessing), on one thread so row order and the files'
// bytes are the same on every run of the same commit.
import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";
import { createHash } from "node:crypto";
import { closeSync, openSync, readSync, rmSync, writeSync } from "node:fs";
import { columnsOf, CORE, type TableDef } from "./columns.ts";

const quote = (s: string): string => `'${s.replace(/'/g, "''")}'`;
const ident = (s: string): string => `"${s.replace(/"/g, '""')}"`;

function readCsv(path: string, def: TableDef): string {
  const cols = columnsOf(def)
    .map((c) => `${quote(c.name)}: ${quote(c.type)}`)
    .join(", ");
  return `read_csv(${quote(path)}, header = true, auto_detect = false, columns = {${cols}}, delim = ',', quote = '"', escape = '"', nullstr = '', allow_quoted_nulls = false, compression = 'gzip')`;
}

async function open(path: string): Promise<{ db: DuckDBInstance; con: DuckDBConnection }> {
  const db = await DuckDBInstance.create(path, { threads: "1" });
  const con = await db.connect();
  await con.run("SET preserve_insertion_order = true");
  return { db, con };
}

/** Writes <dir>/<table>.parquet for each table from <dir>/<table>.csv.gz. */
export async function writeParquet(dir: string, defs: readonly TableDef[]): Promise<void> {
  const { db, con } = await open(":memory:");
  try {
    for (const def of defs)
      await con.run(
        `COPY (SELECT * FROM ${readCsv(`${dir}/${def.name}.csv.gz`, def)}) TO ${quote(`${dir}/${def.name}.parquet`)} (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 100000)`,
      );
  } finally {
    con.closeSync();
    db.closeSync();
  }
}

/**
 * etd.duckdb: every table from its Parquet file, with table and column comments, and views that
 * put every fact table's core columns in one place and join them to their sources and places.
 */
export async function writeDuckdb(
  dir: string,
  tablesDir: string,
  facts: readonly TableDef[],
  reference: readonly TableDef[],
): Promise<void> {
  const path = `${dir}/etd.duckdb`;
  rmSync(path, { force: true });
  rmSync(`${path}.wal`, { force: true });
  const { db, con } = await open(path);
  try {
    for (const def of [...reference, ...facts]) {
      await con.run(
        `CREATE TABLE ${ident(def.name)} AS SELECT * FROM read_parquet(${quote(`${tablesDir}/${def.name}.parquet`)})`,
      );
      await con.run(
        `COMMENT ON TABLE ${ident(def.name)} IS ${quote(`${def.title}. ${def.description}`)}`,
      );
      for (const c of columnsOf(def))
        await con.run(
          `COMMENT ON COLUMN ${ident(def.name)}.${ident(c.name)} IS ${quote(c.description)}`,
        );
    }
    const core = CORE.map((c) => ident(c.name)).join(", ");
    await con.run(
      `CREATE VIEW all_facts AS ${facts.map((d) => `SELECT ${core} FROM ${ident(d.name)}`).join(" UNION ALL ")}`,
    );
    await con.run(
      `COMMENT ON VIEW all_facts IS ${quote("Every fact table's core columns, one row per fact. Filter by dataset, scope, measure and fiscal_year before comparing anything: never add rows across datasets, scopes or years.")}`,
    );
    await con.run(
      `CREATE VIEW facts_cited AS SELECT f.*, s.publisher AS source_publisher, s.title AS source_title, s.url AS source_url, s.page AS source_page, s.retrieved AS source_retrieved, s.source_updated, s.source_updated_basis, s.terms AS source_terms, p.url AS place_url FROM all_facts f JOIN sources s USING (source_id) LEFT JOIN places p ON p.place_id = f.place_id AND p.place_kind = f.place_kind`,
    );
    await con.run(
      `COMMENT ON VIEW facts_cited IS ${quote("all_facts with each row's source (publisher, title, address, landing page, the day we read it, the day the publisher last changed it, its terms) and the place's page on the site.")}`,
    );
    for (const def of facts) {
      await con.run(
        `CREATE VIEW ${ident(`${def.name}_cited`)} AS SELECT t.*, s.publisher AS source_publisher, s.title AS source_title, s.url AS source_url, s.page AS source_page, s.retrieved AS source_retrieved, s.source_updated, s.source_updated_basis FROM ${ident(def.name)} t JOIN sources s USING (source_id)`,
      );
    }
    await con.run("CHECKPOINT");
  } finally {
    con.closeSync();
    db.closeSync();
  }
}

/** Runs a query against a DuckDB file or Parquet files, for the tests and the manifest. */
export async function query(sql: string, path = ":memory:"): Promise<unknown[][]> {
  const db = await DuckDBInstance.create(path, {
    threads: "1",
    access_mode: path === ":memory:" ? "automatic" : "read_only",
  });
  const con = await db.connect();
  try {
    const rows: unknown[][] = (await con.runAndReadAll(sql)).getRows();
    return rows;
  } finally {
    con.closeSync();
    db.closeSync();
  }
}

/** DuckDB's main header: its first 4096 bytes, an 8-byte checksum of the rest first. */
const HEADER = 4096;
/** Where DuckDB keeps the random 16-byte identifier it gives a new database file. */
const IDENTIFIER_AT = 124;
const MASK = (1n << 64n) - 1n;

/** DuckDB's checksum of a block (src/common/checksum.cpp): 8-byte words, multiplied and xored. */
function headerChecksum(block: Buffer): bigint {
  let r = 5381n;
  for (let i = 8; i + 8 <= block.length; i += 8)
    r ^= (block.readBigUInt64LE(i) * 0xbf58476d1ce4e5b9n) & MASK;
  return r;
}

/**
 * DuckDB writes a random identifier into each new file's header, the only bytes that differ
 * between two builds of the same commit. It is replaced by one taken from `seed` (the commit and
 * bundle), and the header's checksum recomputed, so the same commit gives the same file.
 */
export function fixIdentifier(path: string, seed: string): void {
  const fd = openSync(path, "r+");
  try {
    const block = Buffer.alloc(HEADER);
    readSync(fd, block, 0, HEADER, 0);
    if (block.subarray(8, 12).toString("latin1") !== "DUCK")
      throw new Error(`${path} isn't a DuckDB file`);
    if (block.readBigUInt64LE(0) !== headerChecksum(block))
      throw new Error(
        `${path}: DuckDB's header checksum isn't the one this reads; leave the identifier`,
      );
    createHash("sha256").update(seed).digest().copy(block, IDENTIFIER_AT, 0, 16);
    block.writeBigUInt64LE(headerChecksum(block), 0);
    writeSync(fd, block, 0, HEADER, 0);
  } finally {
    closeSync(fd);
  }
}
