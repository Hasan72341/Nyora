import { HOSTS, dataDir, git, gitState, run } from './workspace.mjs';

async function resolveCommit(repoDir, ref) {
  const probe = async () => (await run('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd: repoDir, allowFailure: true })).stdout;
  let sha = await probe();
  if (!sha) {
    await run('git', ['fetch', '--quiet', 'origin'], { cwd: repoDir, allowFailure: true });
    sha = await probe();
  }
  if (!sha) throw new Error(`"${ref}" is not a commit in ${repoDir} (checked locally and on origin)`);
  return sha;
}

const hasCommit = async (repoDir, sha) => (await run('git', ['cat-file', '-e', `${sha}^{commit}`], { cwd: repoDir, allowFailure: true })).code === 0;

/**
 * Point every host's `data` submodule at the same engine commit. Refuses dirty checkouts unless
 * `stash` is set (the stash keeps the old edits recoverable); the submodule pointer changes are left
 * for the user to review and commit in each host repo.
 */
export async function pin(workspace, ref, { hosts = Object.keys(HOSTS), stash = false, log } = {}) {
  const source = dataDir(workspace, 'helper');
  const sha = await resolveCommit(source, ref);
  const results = [];
  for (const host of hosts) {
    const dir = dataDir(workspace, host);
    const before = await gitState(dir);
    if (before.dirty) {
      if (!stash) throw new Error(`${host}: ${dir} has ${before.dirty} local change(s). Commit them to nyora-data-driven (they are lost to every other host otherwise) or rerun with --stash.`);
      await git(dir, 'stash', 'push', '--include-untracked', '--quiet', '-m', `nyora-engine pin ${sha.slice(0, 7)} (previous local edits)`);
      log?.warn(`${host}: stashed ${before.dirty} local change(s) in ${dir}`);
    }
    if (!(await hasCommit(dir, sha))) {
      const local = await run('git', ['fetch', '--quiet', source, sha], { cwd: dir, allowFailure: true });
      if (local.code !== 0) await run('git', ['fetch', '--quiet', 'origin', sha], { cwd: dir });
    }
    await git(dir, 'checkout', '--quiet', '--detach', sha);
    const after = await gitState(dir);
    if (after.commit !== sha) throw new Error(`${host}: checkout landed on ${after.short}, expected ${sha.slice(0, 7)}`);
    results.push({ host, dir, previous: before.commit, commit: sha, changed: before.commit !== sha, stashed: before.dirty });
    log?.ok(`${host}: ${before.short} -> ${sha.slice(0, 7)}${before.commit === sha ? ' (already there)' : ''}`);
  }
  return { sha, results };
}
