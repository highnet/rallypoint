// Change-scoped Flow checks.
//
// .rallypoint/flow.json lists the local checks Flow runs for a pull request.
// A check is either a string (a command that always runs, the original
// format) or an object:
//
//   { "name": "browser", "run": "npm run test:browser", "paths": ["app/**", "public/**"] }
//
// An object check without "paths" always runs. With "paths" it runs only when
// the pull request changed a file that matches one of the globs. A top-level
// "fullOn" list names the paths that escalate to every check (lockfiles, CI or
// Rallypoint's own scripts, test infrastructure).
//
// The selection fails safe. Whenever the changed files cannot be established,
// or when the diff selects no check at all, every check runs. So do changes to
// .rallypoint/flow.json, .rallypoint/config.json or .rallypoint/scripts/ changed,
// and when a changed path contains a line break or control character: a pull
// request cannot narrow its own gate. A skipped check
// never ran and is never reported as passed.
//
// This module is pure: the git runner is injected, so no test can reach the
// real repository by importing it.

const FLOW_CONFIG = ".rallypoint/flow.json";
// Flow's own scripts and config select the checks, so a change to them runs everything.
const GATE_SCRIPT = ".rallypoint/scripts/";
const GATE_CONFIG = ".rallypoint/config.json";
// Line breaks and other control characters are never trusted to be matched by a glob.
// eslint-disable-next-line no-control-regex
const UNTRUSTED_PATH = new RegExp('[\\u0000-\\u001f\\u007f\\u2028\\u2029]');

/** Glob syntax: "**" crosses "/", "*" and "?" do not, "{a,b}" alternates.
 *  Matching is case-sensitive against the repository-relative path with "/".
 *  Wildcards match every character, line breaks included (git accepts line
 *  breaks and other control characters in file names), so "**" compiles to
 *  "[\\s\\S]*" and not ".*". A glob written with backslashes is refused. */
const escape = char => (/[\\^$.*+?()[\]{}|/-]/.test(char) ? "\\" + char : char);

export function globToRegExp(glob) {
  if (typeof glob !== "string" || !glob.trim()) throw Error("Glob must be a non-empty string.");
  if (glob.startsWith("/") || glob.split("/").includes("..")) throw Error('Glob "' + glob + '" must be repository-relative.');
  if (glob.includes("\\")) throw Error('Glob "' + glob + '" contains a backslash. Use "/" between path segments.');
  // `./app/**` and `app/` compile, then match nothing, so the check is skipped
  // on every diff. Refuse them instead of validating a gate that cannot fire.
  if (glob.startsWith("./")) throw Error('Glob "' + glob + '" must not start with "./".');
  if (glob.endsWith("/")) throw Error('Glob "' + glob + '" must not end with "/"; it would never match a file.');
  let depth = 0;
  let out = "";
  for (let i = 0; i < glob.length; i++) {
    const char = glob[i];
    if (char === "*") {
      if (glob[i + 1] === "*") {
        i++;
        const slash = glob[i + 1] === "/";
        // "**/" also matches zero directories; a bare "**" matches everything.
        if (slash) i++;
        out += slash ? "(?:[\\s\\S]*/)?" : "[\\s\\S]*";
      } else out += "[^/\\n\\r\\u2028\\u2029]*";
    } else if (char === "?") out += "[^/\\n\\r\\u2028\\u2029]";
    else if (char === "{") { depth++; out += "(?:"; }
    else if (char === "}" && depth) { depth--; out += ")"; }
    else if (char === "," && depth) out += "|";
    else out += escape(char);
  }
  if (depth) throw Error('Glob "' + glob + '" has an unclosed "{".');
  return new RegExp("^" + out + "$");
}

export const matchesGlob = (glob, file) => globToRegExp(glob).test(file);

const globs = (value, where) => {
  if (!Array.isArray(value) || !value.length) throw Error(where + " must be a non-empty array of globs.");
  return value.map(glob => { globToRegExp(glob); return glob; });
};

/** Validate .rallypoint/flow.json. Returns { checks, fullOn, timeoutSeconds, scoped }. */
export function parseFlowConfig(config) {
  const { checks, fullOn, timeoutSeconds } = config ?? {};
  if (!Array.isArray(checks) || !checks.length || !Number.isSafeInteger(timeoutSeconds) || timeoutSeconds < 1)
    throw Error("Configure local checks and timeoutSeconds in .rallypoint/flow.json.");
  const parsed = checks.map((check, index) => {
    if (typeof check === "string") {
      if (!check.trim()) throw Error("Invalid local check.");
      return { name: check, run: check, paths: null };
    }
    if (!check || typeof check !== "object" || Array.isArray(check) || typeof check.run !== "string" || !check.run.trim())
      throw Error("Invalid local check at checks[" + index + "]: use a command string or { run, name?, paths? }.");
    if (check.name !== undefined && (typeof check.name !== "string" || !check.name.trim()))
      throw Error("Invalid local check name at checks[" + index + "].");
    return {
      name: check.name ?? check.run,
      run: check.run,
      paths: check.paths === undefined ? null : globs(check.paths, "checks[" + index + "].paths"),
    };
  });
  const names = parsed.map(check => check.name);
  if (new Set(names).size !== names.length) throw Error("Local check names must be unique.");
  const full = fullOn === undefined ? [] : globs(fullOn, "fullOn");
  return {
    checks: parsed,
    fullOn: full,
    timeoutSeconds,
    scoped: full.length > 0 || parsed.some(check => check.paths),
  };
}

/**
 * Decide which checks run.
 * @param {{name:string, run:string, paths:string[]|null}[]} checks
 * @param {string[]} fullOn
 * @param {string[]|null} changed changed files, or null when they cannot be known
 * @param {string} [unknown] why changed is null
 * @returns {{name:string, run:string, selected:boolean, reason:string}[]}
 */
export function selectChecks(checks, fullOn, changed, unknown = "the changed files could not be computed") {
  const everything = reason => checks.map(({ name, run }) => ({ name, run, selected: true, reason }));
  if (changed === null) return everything("running every check: " + unknown);
  if (!changed.length) return everything("running every check: the diff has no changed files");
  const unusual = changed.find(file => UNTRUSTED_PATH.test(file));
  if (unusual !== undefined)
    return everything("running every check: a changed path contains a line break or control character (" + JSON.stringify(unusual) + ")");
  // A change to the gate's own configuration or scripts can never narrow that gate.
  const gate = changed.find(file => file === FLOW_CONFIG || file === GATE_CONFIG || file.startsWith(GATE_SCRIPT));
  if (gate !== undefined)
    return everything("running every check: " + (gate === FLOW_CONFIG ? "the check configuration changed (" : gate === GATE_CONFIG ? "the Flow configuration changed (" : "a Flow script changed (") + gate + ")");
  const escalation = changed.find(file => fullOn.some(glob => matchesGlob(glob, file)));
  if (escalation !== undefined) return everything("running every check: fullOn matched (" + escalation + ")");
  const selection = checks.map(({ name, run, paths }) => {
    if (!paths) return { name, run, selected: true, reason: "always runs" };
    const hit = changed.find(file => paths.some(glob => matchesGlob(glob, file)));
    return hit === undefined
      ? { name, run, selected: false, reason: "no changed file matches " + paths.join(", ") }
      : { name, run, selected: true, reason: "changed " + hit };
  });
  // A diff that selects nothing proves nothing: fail safe instead of passing vacuously.
  return selection.some(check => check.selected)
    ? selection
    : everything("running every check: the diff selected no check");
}

/**
 * Files changed on the head relative to the merge-base with the integration
 * branch, or { error } when that cannot be established. Renames are listed as
 * a delete plus an add so both paths are considered.
 * @param {(args: string[]) => string} git  returns stdout
 */
export function changedFiles(git, integrationBranch, head = "HEAD") {
  try {
    try { git(["fetch", "--quiet", "origin", integrationBranch]); } catch { /* a stale ref only widens the diff */ }
    const base = git(["merge-base", head, "origin/" + integrationBranch]).trim();
    if (!/^[0-9a-f]{40,64}$/.test(base)) return { error: "no merge-base with origin/" + integrationBranch };
    // The runner must return this untrimmed. A diff that does not end in NUL
    // was trimmed or truncated; fail safe rather than skip checks.
    const diff = git(["diff", "--name-only", "--no-renames", "-z", base, head]);
    if (typeof diff !== "string" || (diff !== "" && !diff.endsWith("\0"))) {
      return { error: "the NUL-separated diff does not end in NUL" };
    }
    const files = diff.split("\0").filter(Boolean);
    return { base, files };
  } catch (error) {
    return { error: String(error?.message ?? error).split("\n")[0].slice(0, 160) };
  }
}

const plural = (count, word) => count + " " + word + (count === 1 ? "" : "s");

/**
 * The text of the recorded result, after the status line.
 * @param {{name:string, selected:boolean, reason:string}[]} selection
 * @param {Map<string, string>} [results] check name to "passed" or "FAILED";
 *   a selected check without an entry has not finished ("selected" or, once the
 *   run ended early, "not reached").
 * @param {boolean} [ended] the run is over, so a selected check without a result was never reached
 */
export function summarize(selection, results = new Map(), ended = false) {
  const ran = selection.filter(check => check.selected);
  const lines = ["Scope: " + ran.length + " of " + plural(selection.length, "check") + " selected."];
  for (const check of ran)
    lines.push("- " + (results.get(check.name) ?? (ended ? "not reached" : "selected")) + ": " + check.name + " (" + check.reason + ")");
  for (const check of selection.filter(check => !check.selected))
    lines.push("- SKIPPED (not run, not counted as passed): " + check.name + " (" + check.reason + ")");
  return lines.join("\n");
}
