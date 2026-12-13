import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { currentCommitSha } from '../lib/current-commit.js';
import { resolveSafeRepoPath } from '../lib/safe-path.js';
import { loadArchivedFeatureIds } from '../lib/archive.js';
import { claimFeature } from '../lib/claims.js';
import { createWorkspace } from '../lib/worktree.js';
import { hash, treeHash } from '../lib/planner.js';
import { loggedExec } from '../lib/run-log.js';
import { writeJsonCas } from '../lib/atomic-write.js';

const read = (file, fallback) => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback;
const key = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const manifest = 'harness.hub.json';

function inspect(root, spec, detailed) {
  const repos = new Map();
  const missing = [], blocked = [], drift = [], conflicts = [];
  const local = read(path.join(root, '.harness/hub.local.json'), {});
  const states = new Map();
  const files = new Map();
  for (const [alias, entry] of Object.entries(spec.repos)) {
    if (!key.test(alias)) throw new Error('Invalid alias');
    const mode = entry.harnessMode || 'full';
    if (!['external','partial','full'].includes(mode)) throw new Error('Unknown harnessMode');
    const dir = Object.hasOwn(local, alias) ? path.resolve(root, local[alias]) : resolveSafeRepoPath(root, entry.path || alias);
    if (!dir || !fs.existsSync(path.join(dir, '.git'))) { missing.push(alias); continue; }
    const data = mode === 'external' ? null : read(path.join(dir, 'feature_list.json'), null);
    if (mode === 'full' && !data?.features) { missing.push(alias); continue; }
    const features = data?.features || [];
    const passed = [...new Set([...features.filter(f => f.status === 'passing').map(f => f.id), ...loadArchivedFeatureIds(dir)])].sort();
    for (const id of passed) states.set(alias + ':' + id, 'passing');
    for (const f of features) {
      const id = alias + ':' + f.id;
      states.set(id, f.status);
      if (f.status !== 'in_progress') continue;
      for (const file of f.scope?.files || []) {
        const ref = alias + ':' + file;
        if (files.has(ref)) conflicts.push([files.get(ref), id, file]);
        files.set(ref, id);
      }
    }
    const commit = currentCommitSha(dir);
    const tree = detailed ? treeHash(dir) : undefined;
    if (!commit || (detailed && !tree)) missing.push(alias);
    repos.set(alias, { dir, mode, commit, tree, passed, active: features.filter(f => f.status === 'in_progress').map(f => f.id) });
  }
  const contracts = {};
  for (const { id, repo, file, expected } of spec.contracts || []) {
    const dir = repos.get(repo)?.dir;
    const target = dir && resolveSafeRepoPath(dir, file);
    const actual = target && fs.statSync(target).isFile() ? hashBytes(target) : null;
    contracts[id] = actual;
    if (!actual || expected !== actual) drift.push(id);
  }
  const edges = spec.dependencies || {};
  const seen = new Set(), stack = new Set();
  function visit(id) {
    if (stack.has(id)) throw new Error('Dependency cycle: ' + id);
    if (seen.has(id)) return;
    stack.add(id);
    for (const dep of edges[id] || []) {
      if (states.get(dep) !== 'passing') blocked.push([id, dep]);
      visit(dep);
    }
    stack.delete(id);
    seen.add(id);
  }
  for (const id of Object.keys(edges)) {
    if (!states.has(id)) missing.push(id);
    visit(id);
  }
  const versions = Object.fromEntries([...repos].map(([alias,{ commit, tree, passed }]) => [alias,{ commit, tree, passed }]));
  const status = { missing, blocked, drift, conflicts, contracts, sharedConstraints: spec.sharedConstraints || [],
    repos: Object.fromEntries([...repos].map(([alias,{ mode, commit, passed, active }]) => [alias,{ mode, commit, passing: passed.length, active }])) };
  return { repos, states, status, versions, fingerprint: hash([spec, versions, contracts]),
    ok: repos.size > 0 && !missing.length && !blocked.length && !drift.length };
}

function hashBytes(file) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

export function hub(root, action, args = []) {
  if (action === 'init') {
    writeJsonCas(path.join(root, manifest), { repos: {}, dependencies: {}, contracts: [], sharedConstraints: [] }, null);
    return { created: manifest };
  }
  while (!fs.existsSync(path.join(root, manifest)) && path.dirname(root) !== root) root = path.dirname(root);
  const file = path.join(root, manifest);
  if (!fs.existsSync(file)) throw new Error('No harness.hub.json found');
  const spec = read(file);
  const dir = path.join(root, '.harness');
  const lock = path.join(dir, 'hub-state.lock.json');
  const receipt = path.join(dir, 'integration.json');
  if (action === 'join') {
    const [alias, repo] = args;
    if (!key.test(alias) || !Object.hasOwn(spec.repos, alias) || !repo || !fs.existsSync(path.resolve(repo,'.git'))) throw new Error('Expected registered alias and Git root');
    const local = path.join(dir, 'hub.local.json');
    fs.mkdirSync(dir, {recursive:true});
    writeJsonCas(local, { ...read(local, {}), [alias]: fs.realpathSync(repo) }, fs.existsSync(local) ? fs.readFileSync(local,'utf8') : null);
    return { joined: alias };
  }
  if (action === 'snapshot') {
    const snapshot = read(lock);
    if (!snapshot) throw new Error('No hub snapshot');
    return { ...snapshot, offline: true, current: false };
  }
  const live = inspect(root, spec, ['verify','check'].includes(action));
  if (action === 'status') return { ...live.status, ok: live.ok, snapshot: read(lock)?.timestamp || null };
  if (action === 'check') return { ...live.status, ok: live.ok && read(receipt)?.fingerprint === live.fingerprint && read(receipt)?.passed === true };
  fs.mkdirSync(dir, {recursive:true});
  if (action === 'sync') {
    if (live.status.missing.length) throw new Error('Partial checkout; retaining last snapshot');
    const snapshot = { timestamp: new Date().toISOString(), versions: live.versions, contracts: live.status.contracts };
    writeJsonCas(lock, snapshot, fs.existsSync(lock) ? fs.readFileSync(lock,'utf8') : null);
    return live.status;
  }
  if (action === 'verify') {
    if (!live.ok || !spec.commands?.e2e) throw new Error('Resolve hub status and configure commands.e2e first');
    const stamp = fs.existsSync(receipt) ? fs.readFileSync(receipt,'utf8') : null;
    const run = loggedExec(spec.commands.e2e, { cwd: root, shell: true });
    const after = inspect(root, read(file), true);
    const passed = run.status === 0 && after.ok && after.fingerprint === live.fingerprint;
    writeJsonCas(receipt, { passed, fingerprint: live.fingerprint, versions: live.versions, recorded_at: new Date().toISOString() }, stamp);
    return { ok: passed };
  }
  if (action === 'claim' || action === 'workspace') {
    const [owner,...ids] = args;
    if (!owner || !ids.length || !key.test(owner)) throw new Error('Expected owner and alias:feature IDs');
    const journal = path.join(dir, 'operations.jsonl');
    for (const ref of ids) {
      const [alias,id,...extra] = ref.split(':');
      const repo = live.repos.get(alias);
      if (!repo || repo.mode !== 'full' || !id || !key.test(id) || extra.length || !live.states.has(ref)
          || live.status.drift.length || live.status.blocked.some(([target]) => target === ref)) throw new Error('Unavailable or blocked: ' + ref);
      const f = read(path.join(repo.dir, 'feature_list.json')).features.find(f => f.id === id);
      if (f?.claim?.owner === owner && (action === 'claim' && Date.parse(f.claim.lease_until) > Date.now() || action === 'workspace' && f.workspace)) continue;
      if (action === 'workspace' && f?.claim?.owner !== owner) throw new Error('Claim first: ' + ref);
      const record = state => fs.appendFileSync(journal, JSON.stringify({ action, owner, ref, state, at: new Date().toISOString() }) + '\n');
      record('started');
      try {
        if (action === 'claim') claimFeature(repo.dir, id, { owner, requireReady: true });
        else createWorkspace(repo.dir, id, { baseBranch: spec.repos[alias].branch || 'main' });
        record('done');
      } catch (error) { record('failed'); throw error; }
    }
    return { action, owner, ids };
  }
  throw new Error('Expected hub init|join|status|sync|verify|check|claim|workspace');
}
