import { verificationPlan, currentEvidence } from '../lib/planner.js';
import { loggedExec } from '../lib/run-log.js';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { readJsonWithStamp, writeJsonCas, RevisionConflictError } from '../lib/atomic-write.js';
import { appendEvent } from '../lib/events.js';
import { FeatureNotFoundError } from '../lib/errors.js';
import { loadConfig } from '../lib/config.js';
import { claimFeature, releaseFeature } from '../lib/claims.js';
import { currentCommitSha } from '../lib/current-commit.js';

export { FeatureNotFoundError };

function isLeaseExpired(claim, now = Date.now()) {
  if (!claim || !claim.lease_until) return true;
  return new Date(claim.lease_until).getTime() <= now;
}

// In solo mode, claim/lease exists underneath but must stay invisible: the
// caller never has to claim first. If the feature is unclaimed (or its
// lease expired), verify claims it for the configured default owner just
// for the duration of this call and releases it afterward, regardless of
// pass/fail. If it's actively claimed by someone else, that's a real
// conflict even in solo mode (e.g. two Agents on the same machine) and
// verify refuses to run rather than racing evidence writes against them.
// In team mode this is a no-op — the caller is expected to already hold a
// claim via `sdlc-harness claim`.
function ensureClaimedForVerify(repoRoot, featureId, config) {
  const { data } = readJsonWithStamp(path.join(repoRoot, 'feature_list.json'));
  const feature = data.features.find((f) => f.id === featureId);
  if (!feature) throw new FeatureNotFoundError(featureId);

  if (config.collaborationMode !== 'solo') {
    if (!feature.claim || isLeaseExpired(feature.claim)) {
      throw new Error(`Feature ${featureId} must have an active claim before verification in team mode`);
    }
    return { autoClaimed: false };
  }

  if (feature.claim && !isLeaseExpired(feature.claim) && feature.claim.owner !== config.defaultOwner) {
    throw new Error(
      `Feature ${featureId} is currently claimed by "${feature.claim.owner}" — cannot verify while another owner holds an active claim.`,
    );
  }
  if (!feature.claim || isLeaseExpired(feature.claim)) {
    claimFeature(repoRoot, featureId, { owner: config.defaultOwner, ttlMinutes: 30 });
    return { autoClaimed: true };
  }
  return { autoClaimed: false };
}

function runOneVerification(repoRoot, verification, exec) {
  if (verification.type === 'manual') {
    throw new Error(
      'Manual verification cannot be executed as a shell command; use "sdlc-harness evidence manual" to record it',
    );
  }
  const result = exec(verification.command, { cwd: repoRoot, shell: true, encoding: 'utf8' });
  return {
    command: verification.command,
    exitCode: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

// The only code path allowed to append "test" evidence: it actually runs
// each declared verification command against the repo, rather than trusting
// a hand-written evidence entry claiming a command passed. Evidence records
// the real exit code and current commit sha so a later reviewer can tell
// whether it still applies to the commit under review.
//
// Manual verification entries are skipped here (not executed, not errored
// on) — a feature can freely mix automated and manual verification, and
// each is recorded independently: automated via this function, manual via
// "sdlc-harness evidence manual". pass-gate.js checks both independently,
// so skipping manual here never lets a feature complete without it.
//
// `exec` defaults to child_process.spawnSync and exists as an injection
// point for tests that need to simulate side effects (like a concurrent
// writer) happening exactly when a verification command runs.
export function runVerify(repoRoot, featureId, { exec = spawnSync, full = false } = {}) {
  const config = loadConfig(path.join(repoRoot, 'harness.config.json'));
  const { autoClaimed } = ensureClaimedForVerify(repoRoot, featureId, config);

  try {
    const featureListPath = path.join(repoRoot, 'feature_list.json');
    const { data, stamp } = readJsonWithStamp(featureListPath);

    const feature = data.features.find((f) => f.id === featureId);
    if (!feature) throw new FeatureNotFoundError(featureId);

    const plan = verificationPlan(repoRoot, feature, { full });
    const verifications = plan.required;
    const automatedVerifications = verifications.filter((v) => v.type !== 'manual');
    const manualSkipped = verifications.length - automatedVerifications.length;
    const started = Date.now();
    const results = automatedVerifications.map((v) => {
      if (!full && !plan.reason && plan.reuse && v.cacheable === true && currentEvidence(feature, v.command, plan).length) {
        return { command: v.command, exitCode: 0, reused: true };
      }
      return runOneVerification(repoRoot, v, plan.progressive && exec === spawnSync ? loggedExec : exec);
    });
    if (plan.progressive && verificationPlan(repoRoot, feature, { full }).fingerprint !== plan.fingerprint) {
      throw new Error('Inputs changed during verification. Re-run verify.');
    }
    // A pure-manual feature (or an all-manual remainder after filtering)
    // has nothing automated to fail, so it's vacuously ok — schema
    // validation already guarantees `verifications` itself is non-empty,
    // so an empty `automatedVerifications` here only ever means "manual
    // only", never "nothing declared at all".
    const ok = automatedVerifications.length === 0 || results.every((r) => r.exitCode === 0);
    const commitSha = currentCommitSha(repoRoot);
    const recordedAt = new Date().toISOString();

    const newEvidence = results.filter(r => !r.reused).map((r) => ({
      kind: 'test',
      ...(plan.progressive ? { input_hash: plan.fingerprint, escalated_reason: plan.reason } : {}),
      command: r.command,
      result: r.exitCode === 0 ? 'passed' : 'failed',
      recorded_at: recordedAt,
      exit_code: r.exitCode,
      commit_sha: commitSha,
    }));

    function applyEvidence(targetData) {
      const targetFeature = targetData.features.find((f) => f.id === featureId);
      if (!targetFeature) throw new FeatureNotFoundError(featureId);
      if (plan.progressive) {
        targetFeature.last_verification = { fingerprint: plan.fingerprint, full, ok };
      }
      targetFeature.evidence = [...(targetFeature.evidence || []), ...newEvidence];
    }

    applyEvidence(data);
    try {
      writeJsonCas(featureListPath, data, stamp);
    } catch (err) {
      if (!(err instanceof RevisionConflictError)) throw err;
      // Another process changed feature_list.json while the verification
      // commands were running (this includes our own auto-claim write, if
      // one happened above). Retry once against the fresh file so we don't
      // clobber the other writer's change with our (still accurate) results.
      const reread = readJsonWithStamp(featureListPath);
      applyEvidence(reread.data);
      writeJsonCas(featureListPath, reread.data, reread.stamp);
    }

    appendEvent(repoRoot, {
      type: 'feature.verified',
      feature_id: featureId,
      ok,
      commit_sha: commitSha,
      duration_ms: Date.now() - started, deferred: plan.deferred, reason: plan.reason,
      reused: results.filter(r => r.reused).length,
      commands: results.map((r) => ({ command: r.command, exit_code: r.exitCode })),
    });

    return { ok, featureId, results, manualSkipped };
  } finally {
    if (autoClaimed) releaseFeature(repoRoot, featureId, { owner: config.defaultOwner });
  }
}
