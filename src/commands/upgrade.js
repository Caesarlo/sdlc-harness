import fs from 'node:fs';
import path from 'node:path';
import { readJsonWithStamp, writeJsonCas } from '../lib/atomic-write.js';
import { loadConfig } from '../lib/config.js';
import { validateSchema } from '../validators/schema.js';
import { doctor } from './context.js';

// Require an explicit list: an exact match with commands.verify alone says
// nothing about whether the remaining checks cover the behavior.
export function upgrade(root, ids, apply) {
  const report = doctor(root);
  if (!ids && !apply) return report;
  const configFile = path.join(root, 'harness.config.json');
  const file = path.join(root, 'feature_list.json');
  const config = loadConfig(configFile);
  if (!config.commands.verify?.trim()) throw new Error('Configure commands.verify before migration');
  const configState = readJsonWithStamp(configFile);
  const state = readJsonWithStamp(file);
  const selected = ids ? [...new Set(ids.split(','))] : [];
  for (const id of selected) {
    if (!report.candidates.includes(id) || report.needsLocalCheck.includes(id)) {
      throw new Error('Expected a reviewed project check and a local check: ' + id);
    }
    const feature = state.data.features.find(f => f.id === id);
    for (const v of feature.verification) {
      if (v.type === 'automated' && v.command === config.commands.verify) v.tier = 'full';
    }
  }
  const validation = validateSchema(state.data, root);
  if (!validation.ok) throw new Error(validation.errors.join('\n'));
  const policy = {
    fullSuiteTriggerPaths: ['package*.json','**/*lock*','src/shared/**','**/migrations/**'],
    ...config.verificationPolicy, sessionCheckProfile: 'fast', requireMilestoneFullVerify: true,
  };
  if (apply) {
    // Enable the gate first. A conflicting feature edit leaves all previous
    // commands mandatory until an explicit retry succeeds.
    if (fs.readFileSync(file, 'utf8') !== state.stamp) throw new Error('Feature list changed');
    writeJsonCas(configFile, { ...configState.data, verificationPolicy: policy }, configState.stamp);
    if (selected.length) writeJsonCas(file, state.data, state.stamp);
  }
  return { dryRun: !apply, policy, selected, reviewInstructions: report.reviewInstructions };
}
