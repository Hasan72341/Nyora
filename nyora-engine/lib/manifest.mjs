import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const buildDir = (workspace) => join(workspace, 'nyora-engine', 'build');

export function writeManifest(workspace, target, manifest) {
  mkdirSync(buildDir(workspace), { recursive: true });
  const file = join(buildDir(workspace), `${target}.json`);
  writeFileSync(file, JSON.stringify({ schema: 1, target, generatedAt: new Date().toISOString(), ...manifest }, null, 2) + '\n');
  return file;
}

/** The one record of "which engine every host builds": committed by the user with the submodule bumps. */
export function writeLock(workspace, lock) {
  const file = join(workspace, 'engine-lock.json');
  writeFileSync(file, JSON.stringify({ schema: 1, generatedAt: new Date().toISOString(), ...lock }, null, 2) + '\n');
  return file;
}
