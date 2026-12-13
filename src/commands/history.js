import fs from 'node:fs';
import path from 'node:path';
import { readJsonWithStamp, writeJsonCas } from '../lib/atomic-write.js';
import { resolveSafeRepoPath } from '../lib/safe-path.js';
import { hash } from '../lib/planner.js';

function store(root, kind, text, extension) {
  const file = '.harness/' + kind + '/' + hash(text) + extension;
  const dest = path.join(root, file);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (!fs.existsSync(dest)) fs.writeFileSync(dest, text, { flag: 'wx' });
  if (fs.readFileSync(dest, 'utf8') !== text) throw new Error('Archive mismatch');
  return file;
}

// Keep the feature specification and every gate witness online. The immutable
// full snapshot supplies history without changing IDs or manual check indices.
export function archiveFeatures(root, id, dryRun) {
  const file = path.join(root, 'feature_list.json');
  const { data, stamp } = readJsonWithStamp(file);
  const targets = data.features.filter(f => (!id || f.id === id) && !f.archive_ref && f.status === 'passing' && !f.claim);
  if (id && !targets.length) throw new Error('Expected an unarchived passing feature');
  if (!dryRun && targets.length) {
    for (const f of targets) {
      const evidence = f.evidence || [];
      if (!Array.isArray(evidence) || evidence.some(e => typeof e !== 'object' || !e?.kind)) throw new Error('Unsupported evidence: ' + f.id);
      f.archive_ref = store(root, 'archive/features', JSON.stringify(f), '.json');
      const keep = new Map();
      for (const e of evidence) {
        if (e.result !== 'passed') continue;
        const key = [e.kind, e.command, e.verification_index, e.reviewer, Boolean(e.ci), e.input_hash === f.accepted_plan?.fingerprint];
        keep.set(JSON.stringify(key), e);
      }
      f.evidence = [...keep.values()];
    }
    writeJsonCas(file, data, stamp);
  }
  return { dryRun, features: targets.map(f => f.id) };
}

export function history(root, feature) {
  if (!feature.archive_ref) return feature.evidence;
  const file = resolveSafeRepoPath(root, feature.archive_ref);
  const text = fs.readFileSync(file, 'utf8');
  if (feature.archive_ref !== '.harness/archive/features/' + hash(text) + '.json') throw new Error('Archive integrity check failed');
  return JSON.parse(text).evidence;
}

export function compact(root, kind, keep, dryRun) {
  const feedback = kind === 'feedback';
  const file = feedback ? resolveSafeRepoPath(root, 'docs/product/feedback-log.md')
    : resolveSafeRepoPath(root, 'progress.md') || resolveSafeRepoPath(root, 'docs/PROGRESS.md');
  if (!file) throw new Error('Missing ' + kind + ' file');
  const text = fs.readFileSync(file, 'utf8');
  const pattern = feedback ? /(?=^-\s+\*\*Date\*\*:)/m : /(?=^###\s+(?:Session\b|\d{4}-\d\d-\d\d))/im;
  const entries = text.split(pattern);
  const header = pattern.test(entries[0]) ? '' : entries.shift();
  const old = entries.slice(0, -keep);
  const retained = old.filter(e => /blocked|unresolved|阻塞|\*\*Disposition\*\*:\s*(Deferred|Monitoring)/i.test(e));
  const count = old.length - retained.length;
  let archive;
  if (!dryRun && count) {
    archive = store(root, kind, text, '.md');
    if (fs.readFileSync(file,'utf8') !== text) throw new Error('Concurrent edit');
    const temp = file + '.' + process.pid + '.compact';
    fs.writeFileSync(temp, header + retained.join('') + entries.slice(-keep).join(''), { flag: 'wx' });
    fs.renameSync(temp, file);
  }
  return { dryRun, count, archive };
}

export function metrics(root) {
  const dir = path.join(root, '.harness/events');
  const totals = { runs: 0, escalated: 0, reused: 0, deferred: 0, duration_ms: 0 };
  for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    if (!name.endsWith('.jsonl')) continue;
    for (const line of fs.readFileSync(path.join(dir,name),'utf8').split('\n').filter(Boolean)) {
      const event = JSON.parse(line);
      if (event.type !== 'feature.verified') continue;
      totals.runs++;
      totals.escalated += Number(Boolean(event.reason));
      totals.reused += event.reused || 0;
      totals.deferred += event.deferred?.length || 0;
      totals.duration_ms += event.duration_ms || 0;
    }
  }
  return totals;
}
