// Paths of the tax breaks pipeline (docs/tax-breaks-method.md).
import { join } from "node:path";

export const ROOT = join(import.meta.dirname, "..", "..");
export const TAX_BREAKS_DIR = join(ROOT, "data", "tax-breaks");
export const MANIFEST_FILE = join(ROOT, "data", "raw-manifests", "tax-breaks.json");
export const SOURCES_FILE = join(ROOT, "data", "sources", "tax-breaks.json");
export const RAW_REL_DIR = "data/raw/tax-breaks";
