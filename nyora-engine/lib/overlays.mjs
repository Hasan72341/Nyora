import { dataDir, run } from './workspace.mjs';

/**
 * patches.json (domain moves, renames, the canonical dead list) is compiled into two shapes: the
 * engine's own blocked-sources.json and a SourcePatches.kt overlay inside each host that still
 * carries one (the helper's commonMain, the Android app). The generator lives in the engine tree and
 * finds the hosts by their workspace layout; a host whose overlay lags the engine hides or shows
 * sources no other host does, so the compiler regenerates them on `pin` and refuses on `check`.
 */
export async function syncOverlays(workspace, { check = false, python = 'python3' } = {}) {
  const data = dataDir(workspace, 'helper');
  const args = ['-I', 'tools/generate-overlays.py', ...(check ? ['--check'] : [])];
  const result = await run(python, args, { cwd: data, allowFailure: true });
  const text = (result.stdout + '\n' + result.stderr).trim();
  const stale = text.split('\n').filter((l) => l.startsWith('  /') || l.startsWith('  changed: ')).map((l) => l.replace(/^\s+(changed: )?/, ''));
  if (result.code !== 0 && !/STALE/.test(text)) throw new Error(`generate-overlays.py failed: ${text.split('\n').slice(-3).join(' | ')}`);
  return { ok: result.code === 0, stale, text };
}
