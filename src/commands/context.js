import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { resolveSafeRepoPath } from '../lib/safe-path.js';
import { loadFeatureList } from '../lib/load-feature-list.js';
import { loadArchivedFeatures } from '../lib/archive.js';
import { runStatus } from './status.js';
import { runValidate } from './validate.js';

export function documentSlice(root, ref) {
  const [file, anchor] = String(ref).split('#');
  const target = resolveSafeRepoPath(root, file);
  if (!target || !/\.md$/i.test(target) || !fs.statSync(target).isFile()) throw new Error('Invalid document: ' + ref);
  const lines = fs.readFileSync(target, 'utf8').split(/\r?\n/);
  if (!anchor) return lines.slice(0, 80).join('\n').slice(0, 4000);
  const index = lines.findIndex(l => l.replace(/^(?:#+|[-*])\s+/, '').replaceAll('**', '').split(/[ :：]/)[0] === anchor);
  if (index < 0) throw new Error('Unknown anchor: ' + ref);
  const level = lines[index].match(/^#+/)?.[0].length;
  let end = index + 1;
  while (end < lines.length) {
    const line = lines[end];
    if (level ? /^#+\s/.test(line) && line.match(/^#+/)[0].length <= level : /^(?:#+\s|[-*]\s+\*\*)/.test(line)) break;
    end++;
  }
  return lines.slice(index, end).join('\n').trim().slice(0, 4000);
}

export function findFeature(root, id) {
  const data = loadFeatureList(root);
  const feature = data.features.find(f => f.id === id) || loadArchivedFeatures(root).find(f => f.id === id);
  if (!feature) throw new Error('Unknown feature ' + id);
  return feature;
}

export function showFeature(root, id, refs) {
  const f = findFeature(root, id);
  const { title, behavior, status, milestone, scope, verification, dependencies, blocker, source_refs } = f;
  const evidence = (f.evidence || []).slice(-3).map(({ kind, result, recorded_at }) => ({ kind, result, recorded_at }));
  const siblings = loadFeatureList(root).features.filter(x => x.milestone === milestone && x.id !== id && x.status === 'in_progress').map(x => x.id);
  const result = { id, title, status, behavior, milestone, blocker, scope, verification, dependencies, source_refs, siblings, evidence };
  if (fs.existsSync(path.join(root,'.codegraph')) && scope?.symbols?.length) {
    result.codegraph = { query: scope.symbols.join(' '), tool: 'codegraph_explore' };
  }
  if (refs) result.docs = (source_refs || []).map(ref => {
    try { return { ref, text: documentSlice(root, ref) }; }
    catch (error) { return { ref, warning: error.message }; }
  });
  return result;
}

export function context(root, limit, owner) {
  const validation = runValidate(root, { readOnly: true });
  if (!validation.ok && validation.errors.some(e => /^\[(schema|structural)\]|^feature_list/.test(e))) {
    return { valid:false, errors: validation.errors.slice(0,3), next:'validate' };
  }
  const status = runStatus(root);
  const git = spawnSync('git', ['status', '--porcelain', '-z'], { cwd: root, encoding: 'utf8' });
  const summary = list => list.filter(f => !owner || f.owner === owner || !f.owner)
    .slice(0, limit).map(f => [f.id, String(f.title || f.behavior || '').slice(0, 80)]);
  const checkpoint = resolveSafeRepoPath(root, '.harness/checkpoint.json');
  const progress = resolveSafeRepoPath(root, 'progress.md') || resolveSafeRepoPath(root, 'docs/PROGRESS.md');
  return {
    valid: validation.ok, errors: validation.errors.slice(0, 2), counts: status.counts,
    active: summary(status.activeFeatures), ready: summary(status.readyFeatures),
    blocked: status.blockedFeatures.slice(0, limit).map(f => f.id),
    dirty: git.status === 0 ? git.stdout.split('\0').filter(Boolean).length : null,
    gaps: Object.fromEntries(Object.entries(status.traceability).filter(([,v]) => Array.isArray(v)).map(([k,v]) => [k,v.length])),
    checkpoint: checkpoint ? JSON.parse(fs.readFileSync(checkpoint, 'utf8')) : progress ? fs.readFileSync(progress, 'utf8').trim().slice(-350) : null,
    next: 'feature show <id> --with-refs',
  };
}

export function doctor(root) {
  const configFile = path.join(root, 'harness.config.json');
  const config = fs.existsSync(configFile) ? JSON.parse(fs.readFileSync(configFile, 'utf8')) : {};
  const data = loadFeatureList(root);
  const candidates = data.features.filter(f => f.status !== 'passing' && Array.isArray(f.verification) && f.verification.some(v =>
    v.type === 'automated' && v.command && v.command === config.commands?.verify && v.tier !== 'full'));
  const instructions = ['AGENTS.md','AGENTS.sdlc-harness.md','docs/workflow/07-self-acceptance.md'].flatMap(file => {
    const p = resolveSafeRepoPath(root, file);
    return p ? fs.readFileSync(p,'utf8').split('\n').flatMap((l,i) => /npm run check\b|env check|full verification suite/i.test(l) ? [file + ':' + (i+1)] : []) : [];
  });
  return { dryRun: true, profile: config.verificationPolicy?.sessionCheckProfile || 'full',
    reviewInstructions: instructions, candidates: candidates.map(f => f.id),
    needsLocalCheck: candidates.filter(f => !f.verification.some(v => v.type === 'automated' && v.command !== config.commands.verify && v.tier !== 'full')).map(f => f.id),
    suggestion: 'Review candidates, add targeted checks and set tier=full only on project-wide checks. Configure commands.verify before enabling requireMilestoneFullVerify.' };
}
