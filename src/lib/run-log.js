import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

export function loggedExec(command, options) {
  const dir = path.join(options.cwd, '.harness', 'runs');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, Date.now() + '-' + randomUUID() + '.log');
  const fd = fs.openSync(file, 'wx', 0o600);
  try {
    const result = spawnSync(command, { ...options, stdio: ['ignore', fd, fd] });
    if (result.status !== 0) console.error('Failed: ' + command + ' — log: ' + file);
    return result;
  } finally {
    fs.closeSync(fd);
  }
}

export function lastLog(root, lines) {
  const dir = path.join(root, '.harness', 'runs');
  const name = fs.readdirSync(dir).filter(n => n.endsWith('.log')).sort().at(-1);
  if (!name) throw new Error('No logs');
  const fd = fs.openSync(path.join(dir, name), 'r');
  try {
    const buffer = Buffer.alloc(65536);
    const size = fs.readSync(fd, buffer, 0, buffer.length, Math.max(0, fs.fstatSync(fd).size - buffer.length));
    return buffer.toString('utf8', 0, size).trimEnd().split('\n').slice(-lines).join('\n');
  } finally { fs.closeSync(fd); }
}
