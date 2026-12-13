import { validatePassGate } from '../validators/pass-gate.js';
import { loggedExec } from './run-log.js';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { loadConfig } from './config.js';
import { currentCommitSha } from './current-commit.js';
import { readJsonWithStamp, writeJsonCas } from './atomic-write.js';

export const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const configuration = root => loadConfig(path.join(root, 'harness.config.json'));
const unique = items => [...new Set(items.filter(Boolean))];

function git(root, ...args) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 32 << 20 });
  return r.status === 0 ? r.stdout.split('\0').filter(Boolean) : null;
}

function metadata(file) {
  return ['feature_list.json', 'progress.md', 'docs/PROGRESS.md'].includes(file)
    || file.startsWith('.harness/');
}

// Hash working bytes, including untracked sources. Never follow links or trust
// submodule directories as ordinary files. A missing digest disables reuse.
export function treeHash(root) {
  // Git already stores content hashes for unchanged files. Only read dirty
  // or untracked contents in JS, especially in repos with large assets.
  const index = git(root, 'ls-files', '--stage', '-z');
  const dirty = git(root, 'ls-files', '--modified', '--others', '--exclude-standard', '-z');
  if (!index || !dirty) return null;
  const digest = createHash('sha256');
  const modified = new Set(dirty);
  for (const entry of index) {
    const file = entry.slice(entry.indexOf('\t') + 1);
    if (metadata(file) || modified.has(file)) continue;
    if (!/^100[0-7]{3} [0-9a-f]+ 0\t/.test(entry)) return null;
    digest.update(entry).update('\0');
  }
  for (const file of unique(dirty).sort()) {
    if (metadata(file)) continue;
    const target = path.join(root, file);
    const stat = fs.lstatSync(target, { throwIfNoEntry: false });
    if (!stat) continue;
    if (!stat.isFile()) return null;
    digest.update(JSON.stringify([file, stat.mode, stat.size])).update(fs.readFileSync(target));
  }
  return digest.digest('hex');
}

export function verificationPlan(root, feature, { full = false } = {}) {
  const config = configuration(root);
  const policy = config.verificationPolicy;
  const entries = feature.verification || [];
  if (!policy?.requireMilestoneFullVerify) {
    const required = [...entries];
    if (full) {
      if (!config.commands.verify) throw new Error('Configure commands.verify first');
      for (const command of unique([config.commands.verify, config.commands.e2e])) {
        if (!entries.some(v => v.type !== 'manual' && v.command === command)) required.push({ type: 'automated', command });
      }
    }
    return { required, deferred: [], progressive: false };
  }
  const pending = entries.filter(v => v.type !== 'manual' && v.tier === 'full');
  const local = entries.filter(v => !pending.includes(v));
  const triggers = policy.fullSuiteTriggerPaths || [];
  const base = policy.baseRef || feature.verification_base || 'HEAD';
  const tracked = git(root, 'diff', '--name-only', '-z', '--end-of-options', base, '--');
  const others = git(root, 'ls-files', '--others', '--exclude-standard', '-z');
  const changed = unique([...(tracked || []), ...(others || []), ...(feature.scope?.files || [])]).filter(f => !metadata(f));
  const risk = changed.find(file => triggers.some(pattern => path.matchesGlob?.(file, pattern) ?? true));
  const reason = full ? 'explicit' : feature.risk === 'high' ? 'high risk'
    : risk || (triggers.length && (!tracked || !others) ? 'unknown diff' : null);
  if (entries.some(v => v.type !== 'manual' && !v.command?.trim())) throw new Error('Empty verification command');
  const escalate = Boolean(reason);
  if (escalate && !config.commands.verify && !pending.length) throw new Error('Full verification required: configure commands.verify');
  const canDefer = !escalate && local.some(v => v.type !== 'manual');
  const required = canDefer ? local : [...entries];
  if (escalate) {
    for (const command of unique([config.commands.verify, config.commands.e2e])) {
      if (!required.some(v => v.type !== 'manual' && v.command === command)) required.push({ type: 'automated', command });
    }
  }
  const tree = treeHash(root);
  const commit = currentCommitSha(root);
  const fingerprint = hash([tree, commit, entries, feature.scope, feature.risk, config, process.version, process.platform, process.arch, process.env.HARNESS_ENV_KEY]);
  const previous = feature.last_verification;
  if (!full && previous?.fingerprint === fingerprint && previous.full && !escalate) {
    return verificationPlan(root, feature, { full: true });
  }
  return { progressive: true, required, deferred: canDefer ? pending.map(v => v.command) : [],
    reason, fingerprint, tree, commit, reuse: Boolean(tree && policy.reuseEvidence && process.env.HARNESS_ENV_KEY) };
}

export function currentEvidence(feature, command, plan) {
  const latest = (feature.evidence || []).findLast(e => e.kind === 'test' && e.command === command);
  return latest?.result === 'passed' && latest.input_hash === plan.fingerprint ? [latest] : [];
}

function acceptance(root, milestone, features, config) {
  const commands = unique([config.commands.verify, config.commands.e2e,
    ...(milestone.verification || []).map(v => v.command),
    ...features.flatMap(f => f.verification.filter(v => v.type !== 'manual' && v.tier === 'full').map(v => v.command))]);
  if (!commands.length || (!config.commands.verify && !milestone.verification?.length && !features.some(f =>
    f.verification.some(v => v.type !== 'manual' && v.tier === 'full')))) throw new Error('No full verification configured');
  if (milestone.verification?.some(v => v.type !== 'automated' || !v.command)) throw new Error('Expected automated milestone checks');
  const tree = treeHash(root);
  if (!tree) throw new Error('A Git worktree with fingerprintable inputs is required');
  const { acceptance: previous, groups, ...spec } = milestone;
  const fingerprint = hash([tree, commands, spec, features, config, process.version, process.platform]);
  return { commands, fingerprint };
}

export function assertAccepted(root, milestone, features) {
  const config = configuration(root);
  if (!config.verificationPolicy?.requireMilestoneFullVerify && !features.some(f => f.accepted_plan)) return;
  if (!milestone.acceptance?.passed || milestone.acceptance.fingerprint !== acceptance(root, milestone, features, config).fingerprint) {
    throw new Error('Missing or stale milestone verification: run milestone verify ' + milestone.id);
  }
}

export function verifyMilestone(root, id, group, exec = loggedExec) {
  const file = path.join(root, 'feature_list.json');
  const { data, stamp } = readJsonWithStamp(file);
  const milestone = data.milestones.find(m => m.id === id);
  if (!milestone) throw new Error('Unknown milestone ' + id);
  const features = data.features.filter(f => f.milestone === id && (!group || f.group === group));
  if (!features.length || features.some(f => f.status !== 'passing')) throw new Error('All selected features must be passing');
  const config = configuration(root);
  const checks = validatePassGate({ ...data, features }, null, new Set(), config);
  if (checks.errors.length) throw new Error(checks.errors.join('\n'));
  const plan = acceptance(root, milestone, features, config);
  const results = [];
  for (const command of plan.commands) {
    const { status } = exec(command, { cwd: root, shell: true, stdio: 'inherit' });
    results.push({ command, status });
    if (status !== 0) break;
  }
  const passed = results.every(r => r.status === 0) && plan.fingerprint === acceptance(root, milestone, features, configuration(root)).fingerprint;
  const record = { passed, fingerprint: plan.fingerprint, results, recorded_at: new Date().toISOString(), commit_sha: currentCommitSha(root) };
  if (group) milestone.groups = { ...milestone.groups, [group]: record };
  else milestone.acceptance = record;
  writeJsonCas(file, data, stamp);
  return record;
}
