// Paths and constants of the contracts pipeline (docs/contracts-method.md).
import { join } from "node:path";

export const ROOT = join(import.meta.dirname, "..", "..");
export const CONTRACTS_DIR = join(ROOT, "data", "contracts");
export const MANIFEST_FILE = join(ROOT, "data", "raw-manifests", "contracts.json");
export const SOURCES_FILE = join(ROOT, "data", "sources", "contracts.json");
export const RAW_REL_DIR = "data/raw/contracts";
