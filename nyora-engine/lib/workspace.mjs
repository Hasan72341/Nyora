import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The hosts that compile the engine sources. Each carries the data repo as a git submodule at
 * `data`; the compiler pins all of them to one commit and runs each host's own build glue. The iOS
 * framework is a Kotlin/Native target of the helper checkout, so iOS has no host of its own.
 */
export const HOSTS = {
  helper: {
    repo: 'nyora-shared-datadriven',
    data: 'data',
    role: 'cloud helper (api.nyora.xyz, serves nyora-web) and the desktop helper jar',
  },
  android: { repo: 'nyora-android', data: 'data', role: ':engine module compiled into the APK' },
};

/** Host ids the build targets name: iOS compiles in the helper checkout (its Kotlin/Native targets). */
const TARGET_HOSTS = { ...HOSTS, ios: HOSTS.helper };

/** Checkouts a workspace must hold besides the hosts (the iOS app receives the framework). */
const CLIENTS = ['nyora-ios'];

/** Every buildable target and the host checkout it compiles from. */
export const TARGETS = {
  helper: { host: 'helper', summary: 'nyora-helper.jar (cloud helper, desktop helper)' },
  web: { host: 'helper', summary: 'web tier of the helper: Wall-B hidden, deploy via deploy-helper.yml' },
  desktop: { host: 'helper', summary: 'Electron helper bundle: vendor/helper sync + package-helper.mjs' },
  android: { host: 'android', summary: ':engine AAR (and the APK with --apk)' },
  ios: { host: 'helper', summary: 'engine tests on the JVM, then on the iOS simulator and NyoraEngine.xcframework (Kotlin/Native) on a Mac' },
};

export function findWorkspace(start = process.cwd()) {
  if (process.env.NYORA_WORKSPACE) return resolve(process.env.NYORA_WORKSPACE);
  let dir = resolve(start);
  for (;;) {
    if (looksLikeWorkspace(dir)) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  const own = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  if (looksLikeWorkspace(own)) return own;
  throw new Error('Nyora workspace not found (a directory holding nyora-shared-datadriven, nyora-android and nyora-ios); set NYORA_WORKSPACE');
}

const looksLikeWorkspace = (dir) =>
  [...Object.values(HOSTS).map((h) => h.repo), ...CLIENTS].every((repo) => existsSync(join(dir, repo)));

export const hostDir = (workspace, host) => join(workspace, TARGET_HOSTS[host].repo);
export const dataDir = (workspace, host) => join(workspace, TARGET_HOSTS[host].repo, TARGET_HOSTS[host].data);

export async function run(file, args, { cwd, env, capture = true, allowFailure = false, input } = {}) {
  return new Promise((done, reject) => {
    const merged = { ...process.env, ...env };
    for (const key of Object.keys(merged)) if (merged[key] === undefined) delete merged[key]; // `{ X: undefined }` unsets X
    // On Windows npm/npx are .cmd shims, which Node only spawns through a shell.
    if (process.platform === 'win32' && /^(npm|npx)$/.test(file)) file += '.cmd';
    const viaShell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(file);
    if (viaShell) args = args.map((a) => (/[\s"]/.test(a) ? `"${a.replaceAll('"', '\\"')}"` : a));
    const child = spawn(file, args, {
      cwd,
      env: merged,
      shell: viaShell,
      stdio: [input === undefined ? 'ignore' : 'pipe', capture ? 'pipe' : 'inherit', capture ? 'pipe' : 'inherit'],
    });
    let out = '';
    let err = '';
    child.stdout?.on('data', (d) => { out += d; });
    child.stderr?.on('data', (d) => { err += d; });
    if (input !== undefined) child.stdin.end(input);
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      const result = { code, signal, stdout: out.trim(), stderr: err.trim() };
      if (code === 0 || allowFailure) done(result);
      else reject(Object.assign(new Error(`${file} ${args.join(' ')} exited with ${signal || code}${capture ? `\n${(err || out).trim().split('\n').slice(-25).join('\n')}` : ''}`), result));
    });
  });
}

export async function git(cwd, ...args) {
  return (await run('git', args, { cwd })).stdout;
}

export async function gitState(repoDir) {
  const commit = await git(repoDir, 'rev-parse', 'HEAD');
  const status = (await git(repoDir, 'status', '--short', '--untracked-files=all')).split('\n').filter(Boolean);
  const branch = (await run('git', ['symbolic-ref', '--short', '-q', 'HEAD'], { cwd: repoDir, allowFailure: true })).stdout || null;
  const remote = (await run('git', ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'], { cwd: repoDir, allowFailure: true })).stdout || null;
  return { commit, short: commit.slice(0, 7), branch, remote, dirty: status.length, status };
}

export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
export const exists = existsSync;
