// Making a claim visible on the remote from its first minute.
//
// ## Why this exists
//
// A janitor decides whether a claim is abandoned from what it can see, and
// almost everything it can see comes from GitHub. A worker, meanwhile, commits
// locally and pushes late — so a live session doing real work is indis-
// tinguishable from a dead one until it pushes something. A janitor running on
// the worker's own machine can consult `git worktree list` and tell the
// difference; a janitor running anywhere else cannot, and is left with exactly
// the GitHub-only evidence that was misleading in the first place.
//
// The beacon closes that gap at the one moment the protocol still has the
// session's attention. When `claim.mjs` records a claim, it also publishes the
// branch it just prescribed, pointing at the integration branch tip. From then
// on the claim is visible to every observer on every host, not just the one the
// worker happens to be sitting at.
//
// ## What this does not do
//
// It does not keep the signal fresh. A beacon pushed at the moment of the claim
// goes stale at exactly the same moment the claim comment does, so it extends
// `release-claim.mjs`'s "no issue branch moved inside `staleClaimHours`" guard
// by precisely zero minutes. Only a branch that keeps moving does that, and
// nothing here can make a worker push again — `claim.mjs` is the last point
// where the protocol holds the session's hand.

import { randomUUID } from "node:crypto";

/**
 * @typedef {{
 *   integrationBranch?: string,
 *   branchPrefix: string,
 * }} BeaconPushConfig
 */

/** @param {unknown} error */
const describe = (error) =>
  error instanceof Error ? error.message.split("\n")[0] : String(error);

/**
 * Publish the branch a claim just prescribed, pointing at the integration
 * branch tip.
 *
 * Best-effort by design: every failure path reports and returns rather than
 * throwing, because the claim itself has already succeeded by the time this
 * runs and an unpublished branch is a weaker signal, not a broken claim.
 *
 * @param {{
 *   branch: string,
 *   config: BeaconPushConfig,
 *   git: (...args: string[]) => string,
 *   stdout?: (line: string) => void,
 *   stderr?: (line: string) => void,
 * }} options
 * @returns {{ pushed: boolean, reason: string }}
 */
export const beaconPush = ({
  branch,
  config,
  git,
  stdout = () => {},
  stderr = () => {},
}) => {
  const integration = config.integrationBranch ?? "main";
  const remoteIntegration = `origin/${integration}`;
  // Remote-tracking refs and FETCH_HEAD can be changed by another worktree
  // between fetch and rev-parse. This private ref identifies this fetch alone.
  const fetchedRef = `refs/rallypoint/beacon/${randomUUID()}`;

  let tip;
  let fetchError;
  try {
    // Do not infer the base from the worker's HEAD or a previously fetched
    // tracking ref. Either may lag behind the integration branch.
    git("fetch", "--quiet", "--no-tags", "--no-write-fetch-head", "origin", `refs/heads/${integration}:${fetchedRef}`);
    tip = git("rev-parse", "--verify", `${fetchedRef}^{commit}`);
  } catch (error) {
    fetchError = error;
  } finally {
    try {
      // When the tip was resolved, compare before deleting so even an
      // unexpected concurrent change to our private ref is preserved.
      git("update-ref", "-d", fetchedRef, ...(tip ? [tip] : []));
    } catch (error) {
      fetchError ??= error;
    }
  }
  if (fetchError) {
    const reason = `the current ${remoteIntegration} tip could not be fetched (${describe(fetchError)})`;
    stderr(`No beacon push: ${reason}.`);
    return { pushed: false, reason };
  }

  // Created so the worker can `git checkout` it immediately. An existing branch
  // of the same name is never moved: it may be another worktree's checkout.
  try {
    const existing = git("rev-parse", "--verify", "--quiet", `refs/heads/${branch}^{commit}`);
    if (existing !== tip) {
      const reason = `local branch ${branch} already exists at a different commit`;
      stderr(`No beacon push: ${reason}.`);
      return { pushed: false, reason };
    }
  } catch {
    try {
      git("branch", branch, tip);
    } catch (error) {
      const reason = `local branch ${branch} could not be created (${describe(error)})`;
      stderr(`No beacon push: ${reason}.`);
      return { pushed: false, reason };
    }
  }

  // An explicit refspec rather than a checkout: `claim.mjs` runs in the
  // worker's own tree and must not move it. `--no-verify` is safe because the
  // exact commit came from the remote integration branch. The empty lease
  // creates the remote branch only if it does not already exist.
  try {
    git("push", "--no-verify", `--force-with-lease=refs/heads/${branch}:`, "origin", `${tip}:refs/heads/${branch}`);
  } catch (error) {
    const reason = `push failed (${describe(error)})`;
    stderr(
      `No beacon push: ${reason}. The claim stands; push ${branch} yourself.`,
    );
    return { pushed: false, reason };
  }

  stdout(`CLAIM_BRANCH_PUSHED=${branch}`);
  return { pushed: true, reason: "published at the integration branch tip" };
};

export default beaconPush;
