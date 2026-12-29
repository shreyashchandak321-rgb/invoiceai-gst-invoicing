// Fails if a tracked file contains something shaped like a real credential. Prints where, never what.
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";

const PATTERNS = {
  "Google API key": /AIza[\w-]{30,}/,
  "Clerk or Stripe secret key": /sk_(test|live)_[A-Za-z0-9]{20,}/,
  "Clerk publishable key": /pk_(test|live)_[A-Za-z0-9+/=$]{24,}/,
  "MongoDB URI with a password": /mongodb(\+srv)?:\/\/[^\s:/<>"'`]+:[^\s@<>"'`]+@/,
  "Private key": /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  "GitHub token": /gh[pousr]_[A-Za-z0-9]{30,}/,
};
let files;
try {
  files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split("\0").filter(Boolean);
} catch {
  console.error("Run this inside a git repository.");
  process.exit(2);
}
let found = 0;
for (const file of files) {
  const info = statSync(file, { throwIfNoEntry: false });
  if (!info?.isFile() || info.size > 2_000_000) continue;
  readFileSync(file, "utf8").split("\n").forEach((line, i) => {
    for (const [name, pattern] of Object.entries(PATTERNS)) {
      if (pattern.test(line)) {
        found++;
        console.error(`${file}:${i + 1}  ${name}`);
      }
    }
  });
}
console.log(found ? `\n${found} possible secret(s). Remove them, then rotate the key: deleting the line isn't enough.` : `No secrets found in ${files.length} files.`);
process.exit(found ? 1 : 0);
