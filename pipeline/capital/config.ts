// Paths of the capital pipeline (docs/capital-method.md).
import { join } from "node:path";

export const ROOT = join(import.meta.dirname, "..", "..");
export const CAPITAL_DIR = join(ROOT, "data", "capital");
export const MANIFEST_FILE = join(ROOT, "data", "raw-manifests", "capital.json");
export const SOURCES_FILE = join(ROOT, "data", "sources", "capital.json");
export const RAW_REL_DIR = "data/raw/capital";
