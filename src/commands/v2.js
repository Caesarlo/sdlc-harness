import { upgrade } from './upgrade.js';
import { verificationPlan, verifyMilestone } from '../lib/planner.js';
import { lastLog } from '../lib/run-log.js';
import { archiveFeatures, history, compact, metrics } from './history.js';
import { hub } from './hub.js';
import { context, doctor, documentSlice, findFeature, showFeature } from './context.js';
import { runStatus } from './status.js';

const usage = {
  context: '[--hub] [--limit 3] [--owner name] [--budget 800]',
  docs: 'show <path.md#anchor>',
  doctor: '[--dry-run]',
  upgrade: '--dry-run|--apply [--features ID,ID]',
  progress: 'compact [--keep 5] [--apply]',
  history: '--feature <id>',
  metrics: '',
  logs: '[--last] [--tail 100]',
  hub: 'init | join <alias> <path> | status | sync | snapshot | verify | check | claim <owner> <alias:id>... | workspace <owner> <alias:id>...',
};
export const v2Help = Object.fromEntries(Object.entries(usage).map(([name, args]) => [name, {
  summary: name + ' ' + args, usage: [('sdlc-harness ' + name + ' ' + args).trim()],
}]));

export function option(args, name) {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  if (!args[i+1] || args[i+1].startsWith('--')) throw new Error('Missing value for ' + name);
  return args[i+1];
}

function count(args, name, defaultValue) {
  const n = Number(option(args, name) ?? defaultValue);
  if (!Number.isSafeInteger(n) || n < 1 || n > 100000) throw new Error('Invalid ' + name);
  return n;
}

// Keep the output valid JSON. Byte budget is a conservative approximation.
function bounded(data, budget) {
  const raw = JSON.stringify(data);
  if (Buffer.byteLength(raw) <= budget * 3) return data;
  const preview = Buffer.from(raw).subarray(0, Math.max(0, budget * 2 - 50)).toString();
  return { truncated: true, preview };
}

export function dispatchV2(root, command, args) {
  const [sub,id] = args;
  let out;
  if (args.includes('--apply') && args.includes('--dry-run')) throw new Error('Conflicting flags');
  if (command === 'context' || (command === 'status' && args.includes('--for-agent'))) {
    out = args.includes('--hub') ? hub(root,'status') : context(root, count(args,'--limit',3), option(args,'--owner'));
    if (out.valid === false || out.ok === false) process.exitCode = 1;
    out = bounded(out, count(args,'--budget',800));
  } else if (command === 'feature' && sub === 'show') {
    out = bounded(showFeature(root,id,args.includes('--with-refs')), count(args,'--budget',3000));
  } else if (command === 'feature' && sub === 'archive') {
    if (!id || (id.startsWith('--') && id !== '--passing')) throw new Error('Expected feature id or --passing');
    out = archiveFeatures(root,id === '--passing' ? null : id,!args.includes('--apply'));
  } else if (command === 'docs' && sub === 'show') out = documentSlice(root,id);
  else if (command === 'traceability' && args.includes('--gaps-only')) {
    out = runStatus(root).traceability;
    if (!out.ok) process.exitCode = 1;
  } else if (command === 'verify' && args.includes('--plan')) {
    out = verificationPlan(root,findFeature(root,sub),{ full:args.includes('--full') });
  } else if (command === 'milestone' && sub === 'verify') {
    out = verifyMilestone(root,id,option(args,'--group'));
    if (!out.passed) process.exitCode = 1;
  } else if (command === 'doctor') out = doctor(root);
  else if (command === 'upgrade') {
    if (!['--dry-run','--apply'].includes(sub) || (args.includes('--apply') && args.includes('--dry-run'))) {
      throw new Error('Choose upgrade --dry-run or --apply');
    }
    out = upgrade(root, option(args,'--features'), sub === '--apply');
  }
  else if (['progress','feedback'].includes(command) && sub === 'compact') {
    out = compact(root,command,count(args,'--keep',5),!args.includes('--apply'));
  } else if (command === 'history') out = history(root,findFeature(root,option(args,'--feature')));
  else if (command === 'metrics') out = metrics(root);
  else if (command === 'logs') out = lastLog(root,count(args,'--tail',100));
  else if (command === 'hub') {
    out = hub(root,sub,args.slice(1));
    if (out.ok === false) process.exitCode = 1;
  } else return false;
  console.log(typeof out === 'string' ? out : JSON.stringify(out));
  return true;
}
