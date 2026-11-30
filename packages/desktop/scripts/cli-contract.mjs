// CLI contract test — grok-local (Franzferdinan51/local-grok-cli)
//
// Purpose: fail LOUDLY when the grok-local CLI surface this app depends on
// drifts (the old app scraped `grok --help` and silently dropped unsupported
// flags — this test exists so that failure mode can never come back).
//
// Behaviour:
//   - grok-local binary found  -> strict checks, exit 1 on any drift.
//   - binary not found         -> print SKIP and exit 0 (CI runners do not
//                                 have grok-local installed; the Mac does).
//
// Override the binary path with GROK_LOCAL_PATH.
// Checks are read-only: version / update --check / models / inspect.
// Nothing here loads, unloads, or calls a model.

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const candidates = [
  process.env.GROK_LOCAL_PATH,
  join(homedir(), ".local", "bin", "grok-local"),
  join(homedir(), ".local", "bin", "grok-local.exe"),
  "grok-local", // PATH lookup
].filter(Boolean);

// A candidate only counts if it actually executes — a bare PATH name must be
// probed, otherwise a missing binary looks like surface drift instead of SKIP.
let bin = null;
for (const c of candidates) {
  if (c !== "grok-local" && !existsSync(c)) continue;
  const probe = spawnSync(c, ["version", "--json"], { encoding: "utf8", timeout: 15_000 });
  if (!probe.error && probe.status === 0) { bin = c; break; }
}

if (!bin) {
  console.log("cli-contract: SKIP — grok-local binary not found (set GROK_LOCAL_PATH to enforce).");
  process.exit(0);
}

const failures = [];
function check(name, ok, detail = "") {
  if (ok) console.log(`cli-contract: ok   ${name}`);
  else { failures.push(name); console.log(`cli-contract: FAIL ${name} ${detail}`); }
}
function run(args) {
  return execFileSync(bin, args, { encoding: "utf8", timeout: 30_000 });
}
function runJson(args) {
  return JSON.parse(run(args));
}

// 1. version --json shape
try {
  const v = runJson(["version", "--json"]);
  check("version --json has grokLocal", typeof v.grokLocal === "string" && v.grokLocal.length > 0, JSON.stringify(v));
  check("version --json has grokBuild base", typeof v.grokBuild === "string" && v.grokBuild.length > 0);
} catch (e) { check("version --json parses", false, String(e).slice(0, 200)); }

// 2. update --check --json shape (fork release channel — never x.ai)
try {
  const u = runJson(["update", "--check", "--json"]);
  check("update --check --json has latestGrokLocal", typeof u.latestGrokLocal === "string");
  check("update --check --json has updateAvailable bool", typeof u.updateAvailable === "boolean");
  check("update channel is the fork repo",
    typeof u.latestReleaseUrl === "string" && u.latestReleaseUrl.includes("Franzferdinan51/local-grok-cli"),
    String(u.latestReleaseUrl));
} catch (e) { check("update --check --json parses", false, String(e).slice(0, 200)); }

// 3. models lists at least one model and exits clean
try {
  const out = run(["models"]);
  check("models produces output", out.trim().length > 0);
} catch (e) { check("models runs", false, String(e).slice(0, 200)); }

// 4. inspect --json shape (system-status source for the UI)
try {
  const insp = runJson(["inspect", "--json"]);
  check("inspect --json is an object", insp !== null && typeof insp === "object");
} catch (e) { check("inspect --json parses", false, String(e).slice(0, 200)); }

// 5. ACP entrypoint exists: `agent --help` must mention stdio
try {
  const help = run(["agent", "--help"]);
  check("agent stdio subcommand advertised", /stdio/.test(help));
} catch (e) { check("agent --help runs", false, String(e).slice(0, 200)); }

// 6. Home isolation: the binary must not claim the upstream `grok` name/home.
//    version output is grok-local branded (checked in #1 via grokLocal key).

if (failures.length > 0) {
  console.error(`cli-contract: ${failures.length} check(s) failed — grok-local surface has drifted. Update the app contract deliberately.`);
  process.exit(1);
}
console.log("cli-contract: all checks passed.");
