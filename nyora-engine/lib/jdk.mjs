import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { run } from './workspace.mjs';

const javaName = process.platform === 'win32' ? 'java.exe' : 'java';

function javaVersion(home) {
  try {
    const release = readFileSync(join(home, 'release'), 'utf8');
    return release.match(/^JAVA_VERSION="([^"]+)"/m)?.[1] || null;
  } catch { return null; }
}

/**
 * Pick the JDK 17 that compiles the engine. Order: --jdk / NYORA_JDK_DIR, the desktop's verified
 * runtime cache (runtime-lock.json pin, already proven to package the helper), JAVA_HOME when it is
 * a 17, then java_home -v 17 on macOS. Homebrew's openjdk@17 is skipped on purpose: it crashes
 * (SIGBUS in CodeHeap::allocate) on the development Mac.
 */
export function resolveJdk(workspace, explicit) {
  const candidates = [];
  if (explicit) candidates.push({ home: explicit, source: '--jdk' });
  if (process.env.NYORA_JDK_DIR) candidates.push({ home: process.env.NYORA_JDK_DIR, source: 'NYORA_JDK_DIR' });
  const runtime = join(workspace, 'nyora-desktop', '.runtime');
  if (existsSync(runtime)) {
    for (const hash of readdirSync(runtime)) {
      const base = join(runtime, hash);
      try {
        for (const dist of readdirSync(base)) {
          for (const home of [join(base, dist, 'Contents', 'Home'), join(base, dist)]) {
            if (existsSync(join(home, 'bin', javaName))) candidates.push({ home, source: 'nyora-desktop/.runtime (runtime-lock.json pin)' });
          }
        }
      } catch { /* not a runtime directory */ }
    }
  }
  if (process.env.JAVA_HOME) candidates.push({ home: process.env.JAVA_HOME, source: 'JAVA_HOME' });
  for (const c of candidates) {
    const version = javaVersion(c.home);
    if (version && /^17[.\s]/.test(version) && !/\/opt\/homebrew\/Cellar\/openjdk@17\//.test(c.home)) return { ...c, version };
    if (c.source === '--jdk' || c.source === 'NYORA_JDK_DIR') throw new Error(`${c.source}=${c.home} is not a JDK 17 (found ${version || 'no release file'})`);
  }
  throw new Error('No JDK 17 found. Pass --jdk <home>, set NYORA_JDK_DIR, or run `npm run setup:runtime` in nyora-desktop to fetch the pinned one.');
}

/** Gradle with the JDK pinned for both the daemon and the toolchain. */
/**
 * Every host build goes through here: one-shot daemon, the pinned JDK only (no auto-detected JVMs),
 * and enough heap for the build JVM and the Kotlin compile daemon. The Kotlin compiler's JVM
 * backend runs out of a 2 GB heap on the helper's multiplatform module, and a starved compile
 * daemon reports misleading inference errors, so the defaults are generous; a caller's own
 * `-Dorg.gradle.jvmargs` or `-Dkotlin.daemon.jvm.options` wins.
 */
export async function gradle(cwd, tasks, { jdk, extraArgs = [], env = {}, capture = false }) {
  const wrapper = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
  const has = (prefix) => extraArgs.some((a) => a.startsWith(prefix));
  const args = [
    ...tasks,
    '--no-daemon', '--console=plain',
    '-Porg.gradle.java.installations.auto-detect=false',
    `-Porg.gradle.java.installations.paths=${jdk.home}`,
    ...(has('-Dorg.gradle.jvmargs=') ? [] : ['-Dorg.gradle.jvmargs=-Xmx4g']),
    ...(has('-Dkotlin.daemon.jvm.options=') ? [] : ['-Dkotlin.daemon.jvm.options=-Xmx3g']),
    ...extraArgs,
  ];
  return run(wrapper, args, { cwd, env: { JAVA_HOME: jdk.home, ...env }, capture });
}
