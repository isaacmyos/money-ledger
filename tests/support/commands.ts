// Whether a program some tests call is installed: pdftotext (poppler-utils) for the raw PDF
// checks, unzip for the zipped checkbook files. A test that needs one runs only where it is.
import { execFileSync } from "node:child_process";

const found = new Map<string, boolean>();

/** True when `command -v` (here, `<command> -v`) runs; asked once per command and run. */
export function hasCommand(command: "pdftotext" | "unzip"): boolean {
  let yes = found.get(command);
  if (yes === undefined) {
    try {
      execFileSync(command, ["-v"], { stdio: "ignore" });
      yes = true;
    } catch {
      yes = false;
    }
    found.set(command, yes);
  }
  return yes;
}
