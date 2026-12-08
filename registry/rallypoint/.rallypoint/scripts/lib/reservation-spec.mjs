// Ordered-identifier reservations: the pure half — configuration, matching,
// and the arithmetic of "the next free value". No `gh`, no `git`, nothing that
// can reach a repository, so `config.mjs` can validate with it and every rule
// here can be tested without a fake board.
//
// An adopter whose files carry an ordered identifier — a database migration
// version is the canonical one — declares it in `.rallypoint/config.json`:
//
//   "reservations": [
//     { "name": "migration", "glob": "supabase/migrations/*.sql", "pattern": "^(\\d{14})_" }
//   ]
//
// `glob` selects the files (wildcards only in the last path segment), and
// `pattern` is matched against each file's *basename*; its first capture group
// is the value, and must be all digits. `initial` (optional, digits) is the
// value handed out when nothing carries one yet; it defaults to `1`.
//
// Parallel workers each choosing such a value on their own pick the same one,
// and the clash is only found once every pull request exists. `reserve.mjs`
// hands one out instead, under a ref, the way `claim.mjs` hands out issues.

/** Kind names become a ref path component, so they are held to a safe shape. */
export const RESERVATION_NAME = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

/** Where reservation refs live when the config does not say. */
export const DEFAULT_RESERVATION_REF_PREFIX = "rallypoint-reservations/";

const DIGITS = /^\d+$/;

/**
 * @typedef {{ name: string, glob: string, pattern: string, initial?: string }} ReservationSpec
 */

/**
 * @param {{ reservationRefPrefix?: unknown }} config
 * @returns {string}
 */
export const reservationRefPrefix = (config) =>
  typeof config?.reservationRefPrefix === "string" &&
  config.reservationRefPrefix.trim() !== ""
    ? config.reservationRefPrefix
    : DEFAULT_RESERVATION_REF_PREFIX;

/**
 * The configured kinds, or an empty list for a config written before
 * reservations existed.
 *
 * @param {{ reservations?: unknown }} config
 * @returns {ReservationSpec[]}
 */
export const reservationSpecs = (config) =>
  Array.isArray(config?.reservations)
    ? /** @type {ReservationSpec[]} */ (config.reservations)
    : [];

/**
 * Splits a glob into its literal directory and a matcher for the last segment.
 *
 * @param {string} glob
 * @returns {{ directory: string, segments: string[], basename: RegExp }}
 */
export const splitGlob = (glob) => {
  const parts = glob.split("/");
  const last = /** @type {string} */ (parts.pop());
  const source = last
    .split("")
    .map((character) =>
      character === "*"
        ? "[^/]*"
        : character === "?"
          ? "[^/]"
          : character.replace(/[.+^${}()|[\]\\]/g, "\\$&"),
    )
    .join("");

  return {
    directory: parts.join("/"),
    segments: parts,
    basename: new RegExp(`^${source}$`),
  };
};

/**
 * Problems with the optional `reservations` and `reservationRefPrefix` keys.
 * Empty when they are absent, so an older config keeps working unchanged.
 *
 * @param {Record<string, unknown>} config
 * @returns {string[]}
 */
export const validateReservations = (config) => {
  const problems = [];
  const { reservations } = config;

  if (reservations === undefined) return problems;

  if (!Array.isArray(reservations)) {
    return ["`reservations` must be an array when present."];
  }

  const seen = new Set();

  reservations.forEach((entry, index) => {
    const where = `\`reservations[${index}]\``;

    if (typeof entry !== "object" || entry === null) {
      problems.push(`${where} must be an object.`);
      return;
    }

    const { name, glob, pattern, initial } = /** @type {Record<string, unknown>} */ (entry);

    if (typeof name !== "string" || !RESERVATION_NAME.test(name)) {
      problems.push(
        `${where}.name must be lowercase letters, digits, and inner hyphens (it names a ref).`,
      );
    } else if (seen.has(name)) {
      problems.push(`${where}.name \`${name}\` is declared twice.`);
    } else {
      seen.add(name);
    }

    if (typeof glob !== "string" || glob.trim() === "") {
      problems.push(`${where}.glob must be a non-empty string.`);
    } else {
      const parts = glob.split("/");
      if (
        glob.startsWith("/") ||
        parts.some((part) => part === "" || part === "." || part === "..")
      ) {
        problems.push(`${where}.glob must be a relative path with no empty, \`.\`, or \`..\` segment.`);
      } else if (parts.slice(0, -1).some((part) => /[*?[\]]/.test(part))) {
        problems.push(
          `${where}.glob may use wildcards only in its last segment (e.g. \`db/migrations/*.sql\`).`,
        );
      }
    }

    if (typeof pattern !== "string" || pattern === "") {
      problems.push(`${where}.pattern must be a non-empty regular expression string.`);
    } else {
      try {
        // One capture group or more: the first is the value.
        if (new RegExp(`${pattern}|`).exec("")?.length === 1) {
          problems.push(`${where}.pattern must capture the value in a group, e.g. \`^(\\d{14})_\`.`);
        }
      } catch (error) {
        problems.push(`${where}.pattern is not a valid regular expression (${/** @type {Error} */ (error).message}).`);
      }
    }

    if (initial !== undefined && (typeof initial !== "string" || !DIGITS.test(initial))) {
      problems.push(`${where}.initial must be a string of digits when present.`);
    }
  });

  return problems;
};

/**
 * The value a path carries for this kind, or `null` when it is not one of the
 * kind's files or its captured value is not all digits.
 *
 * @param {ReservationSpec} spec
 * @param {string} path Repository-relative path.
 * @returns {string | null}
 */
export const valueOfPath = (spec, path) => {
  const { directory, basename } = splitGlob(spec.glob);
  const slash = path.lastIndexOf("/");
  const parent = slash === -1 ? "" : path.slice(0, slash);
  const name = path.slice(slash + 1);

  if (parent !== directory || !basename.test(name)) return null;

  const value = new RegExp(spec.pattern).exec(name)?.at(1);
  return value !== undefined && DIGITS.test(value) ? value : null;
};

/**
 * The ref (without `refs/heads/`) reserving one value of one kind. The value
 * is the leaf, so the name is deterministic per value and `POST /git/refs`
 * admits exactly one holder — the same atomicity the claim ref relies on.
 *
 * @param {{ prefix: string, name: string, value: string }} input
 */
export const reservationRefName = ({ prefix, name, value }) =>
  `${prefix}${name}/${value}`;

/**
 * @param {string | null | undefined} refName With or without `refs/heads/`.
 * @param {string} prefix
 * @returns {{ name: string, value: string } | null}
 */
export const parseReservationRefName = (refName, prefix) => {
  const bare = (refName ?? "").replace(/^refs\/heads\//, "");
  if (!bare.startsWith(prefix)) return null;
  const match = /^([a-z0-9-]+)\/(\d+)$/.exec(bare.slice(prefix.length));
  return match && RESERVATION_NAME.test(match[1])
    ? { name: match[1], value: match[2] }
    : null;
};

/**
 * The highest of a set of digit strings, compared as integers. `null` when the
 * set is empty.
 *
 * @param {Iterable<string>} values
 * @returns {string | null}
 */
export const highest = (values) => {
  /** @type {string | null} */
  let best = null;
  for (const value of values) {
    if (best === null || BigInt(value) > BigInt(best)) best = value;
  }
  return best;
};

/**
 * The value after `value`, zero-padded to `width` so a fixed-width scheme
 * (`0042` → `0043`, `20261208120000` → `20261208120001`) stays fixed-width.
 *
 * @param {string} value
 * @param {number} width
 */
export const successor = (value, width) =>
  (BigInt(value) + 1n).toString().padStart(width, "0");

/**
 * The next free value: one above everything already taken, never below it.
 *
 * Nothing is reused from a gap. A value below the integration branch's highest
 * would sort before work that has already landed, which is exactly what an
 * ordered identifier must not do; and a gap left by a released reservation is
 * harmless where a collision is not.
 *
 * @param {{ spec: ReservationSpec, taken: string[] }} input
 */
export const nextFreeValue = ({ spec, taken }) => {
  const top = highest(taken);
  if (top === null) return spec.initial ?? "1";
  const width = Math.max(...taken.map((value) => value.length));
  return successor(top, width);
};

/**
 * The message of the commit a reservation ref points at. Like a lease, the
 * record lives in the commit so a reservation is self-describing: which issue
 * holds it is what lets it be released with that issue's claim.
 *
 * @param {{ name: string, value: string, issue: string, agentId: string }} input
 */
export const reservationMessage = ({ name, value, issue, agentId }) =>
  [
    `Rallypoint reservation: ${name} ${value} for #${issue}`,
    "",
    "Reserved so that parallel pull requests cannot choose the same ordered",
    "identifier. Released with the issue's claim, or by `reserve.mjs --sweep`",
    "once that claim is gone.",
    "",
    `Rallypoint-Reservation-Name: ${name}`,
    `Rallypoint-Reservation-Value: ${value}`,
    `Rallypoint-Reservation-Issue: ${issue}`,
    `Rallypoint-Reservation-Agent: ${agentId}`,
  ].join("\n");

/** @param {string} key */
const trailer = (key) =>
  new RegExp(`^Rallypoint-Reservation-${key}:[^\\S\\n]*(\\S+)[^\\S\\n]*$`, "m");

/**
 * @param {string | null | undefined} message
 * @returns {{ name: string, value: string, issue: string, agent: string } | null}
 */
export const parseReservationMessage = (message) => {
  const text = message ?? "";
  const name = text.match(trailer("Name"))?.at(1);
  const value = text.match(trailer("Value"))?.at(1);
  const issue = text.match(trailer("Issue"))?.at(1);
  const agent = text.match(trailer("Agent"))?.at(1);

  if (!name || !value || !issue || !agent) return null;
  if (!RESERVATION_NAME.test(name) || !DIGITS.test(value) || !DIGITS.test(issue)) {
    return null;
  }

  return { name, value, issue, agent };
};
