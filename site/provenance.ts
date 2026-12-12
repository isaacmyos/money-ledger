// Which commit a build came from, and whether its inputs had uncommitted changes. A build from a
// working tree that other workers are editing isn't reproducible (review finding M8), so CI
// refuses one and a local build says so, and dist/build-info.json records it either way.
import { execFileSync } from "node:child_process";

export interface Provenance {
  /** The commit checked out, or null outside a git checkout (some deploy hosts). */
  commit: string | null;
  /** Input files (data/, site/, schema/) that differ from that commit. */
  uncommitted: string[];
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
    return null;
  }
}

export function provenance(root: string): Provenance {
  const commit = git(root, ["rev-parse", "HEAD"])?.trim() ?? null;
  if (commit === null) return { commit, uncommitted: [] };
  const status =
    git(root, ["status", "--porcelain", "--untracked-files=all", "--", ...INPUTS]) ?? "";
  const uncommitted = status
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => line.slice(3));
  return { commit, uncommitted };
}
