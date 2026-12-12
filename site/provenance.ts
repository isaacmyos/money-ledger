// Which commit a build came from, and whether its inputs had uncommitted changes. A build from a
// working tree that other workers are editing isn't reproducible (review finding M8), so CI
// refuses one and a local build says so, and dist/build-info.json records it either way.
import { execFileSync } from "node:child_process";

export interface Provenance {
  /** The commit checked out, or null outside a git checkout (some deploy hosts). */
  commit: string | null;
  /** Input files (data/, site/, schema/) that differ from that commit, or null when git can't say. */
  uncommitted: string[] | null;
}

const INPUTS = ["data", "site", "schema"];

function git(root: string, args: string[]): string | null {
  try {
    return execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    // Not a checkout, or git missing: the caller records "unknown", never "clean".
    return null;
  }
}

export function provenance(root: string): Provenance {
  const commit = git(root, ["rev-parse", "HEAD"])?.trim() ?? null;
  if (commit === null) return { commit, uncommitted: null };
  const status = git(root, ["status", "--porcelain", "--untracked-files=all", "--", ...INPUTS]);
  if (status === null) return { commit, uncommitted: null };
  const uncommitted = status
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => line.slice(3));
  return { commit, uncommitted };
}

export interface InputsVerdict {
  /** Stop the build with this message. */
  error?: string;
  /** Print this and go on. */
  warning?: string;
  /** The build went ahead with uncommitted inputs because the environment asked for it. */
  allowedUncommitted: boolean;
}

/**
 * CI builds only committed inputs, except where the job sets ML_ALLOW_UNCOMMITTED=1: the scheduled
 * refresh builds the data its pipelines just wrote, before committing it (review I9). The opt-in is
 * explicit, printed and recorded in build-info.json, never silent.
 */
export function inputsVerdict(
  origin: Provenance,
  env: Readonly<Record<string, string | undefined>>,
): InputsVerdict {
  if (origin.uncommitted === null)
    return {
      warning:
        "Warning: can't tell whether this build's inputs are committed (no git checkout); build-info.json records clean as null.",
      allowedUncommitted: false,
    };
  const files = origin.uncommitted;
  if (files.length === 0) return { allowedUncommitted: false };
  const list = files.slice(0, 5).join(", ");
  const more = files.length > 5 ? ` and ${files.length - 5} more` : "";
  if (env["ML_ALLOW_UNCOMMITTED"] === "1")
    return {
      warning: `Warning: ML_ALLOW_UNCOMMITTED=1, so building with ${files.length} uncommitted input files (${list}${more}). build-info.json records them.`,
      allowedUncommitted: true,
    };
  if (env["CI"])
    return {
      error: `CI builds only from a clean checkout; uncommitted: ${list}${more}. A data refresh sets ML_ALLOW_UNCOMMITTED=1 (docs/operations.md).`,
      allowedUncommitted: false,
    };
  return {
    warning: `Warning: building with ${files.length} uncommitted input files (${list}${more}). This dist/ can't be reproduced from ${origin.commit?.slice(0, 7) ?? "HEAD"}; build a clean checkout for review or deploy.`,
    allowedUncommitted: false,
  };
}

/** What dist/build-info.json says about where the build came from. */
export function buildInfo(
  origin: Provenance,
  allowedUncommitted: boolean,
): {
  commit: string | null;
  clean: boolean | null;
  uncommitted: string[] | null;
  allowedUncommitted?: true;
} {
  return {
    commit: origin.commit,
    clean: origin.uncommitted === null ? null : origin.uncommitted.length === 0,
    uncommitted: origin.uncommitted,
    ...(allowedUncommitted ? { allowedUncommitted: true as const } : {}),
  };
}
