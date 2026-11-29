import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { dataDir, git, hostDir, run } from './workspace.mjs';

/**
 * nyora-desktop builds from committed copies of three other repositories. Each copy is produced
 * here from one commit with `git archive` (tracked files only, never a working tree), and
 * `vendor/provenance.json` records that commit plus the git tree hash of the copy. The desktop's
 * own test (tests/helper-vendor-provenance.test.mjs) recomputes the tree hashes, so a hand edit
 * to a vendored file fails CI instead of drifting silently.
 */
export const VENDORED = {
  web: {
    repository: 'Nyora-Manga/nyora-web',
    checkout: (ws) => join(ws, 'nyora-web'),
    target: 'vendor/web',
    paths: ['web', 'LICENSE'],
    defaultRef: 'origin/desktop',
  },
  helper: {
    repository: 'Nyora-Manga/nyora-shared-datadriven',
    checkout: (ws) => hostDir(ws, 'helper'),
    target: 'vendor/helper/src',
    paths: ['src'],
    strip: 'src',
    defaultRef: 'HEAD',
  },
  data: {
    repository: 'Nyora-Manga/nyora-data-driven',
    checkout: (ws) => dataDir(ws, 'helper'),
    target: 'vendor/helper/data',
    paths: [],
    defaultRef: 'HEAD',
  },
};

/** The self-hosted onnxruntime-web files are gitignored in nyora-web; its pinned script fetches them. */
const ORT_DIR = 'web/vendor/ort';

export async function resolvePublishedCommit(repoDir, ref) {
  const commit = (await run('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd: repoDir, allowFailure: true })).stdout;
  if (!commit) throw new Error(`"${ref}" is not a commit in ${repoDir}`);
  // A commit that only exists locally cannot be rebuilt by CI or anyone else.
  const remote = (await run('git', ['branch', '-r', '--contains', commit], { cwd: repoDir, allowFailure: true })).stdout;
  if (!remote) throw new Error(`${commit.slice(0, 7)} in ${repoDir} is not on any pushed branch; push it first`);
  return commit;
}

/** The tree hash git would record for `path` if the working tree were committed as it is now. */
export async function workingTreeHash(repoDir, path) {
  const scratch = mkdtempSync(join(tmpdir(), 'nyora-vendor-index-'));
  const env = { GIT_INDEX_FILE: join(scratch, 'index') };
  try {
    await run('git', ['add', '-A', '--', path], { cwd: repoDir, env });
    return (await run('git', ['write-tree', `--prefix=${path}/`], { cwd: repoDir, env })).stdout;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

async function extract(source, commit, spec, destination) {
  const staging = mkdtempSync(join(tmpdir(), 'nyora-vendor-'));
  try {
    const archive = join(staging, 'archive.tar');
    await run('git', ['archive', '--format=tar', '-o', archive, commit, ...spec.paths], { cwd: source });
    const tree = join(staging, 'tree');
    mkdirSync(tree);
    // Relative paths: Windows bsdtar reads a drive letter (`D:\...`) as a remote host.
    await run('tar', ['-xf', 'archive.tar', '-C', 'tree'], { cwd: staging });
    const root = spec.strip ? join(tree, spec.strip) : tree;
    rmSync(destination, { recursive: true, force: true });
    try { renameSync(root, destination); }
    catch (error) { if (error.code !== 'EXDEV') throw error; cpSync(root, destination, { recursive: true }); }
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

/**
 * Re-vendor the desktop's copies. `refs` maps web/helper/data to a commit-ish; anything omitted
 * keeps the commit already recorded in provenance (or the source's default ref when none is).
 */
export async function vendorDesktop(ws, { refs = {}, only, log, desktop = join(ws, 'nyora-desktop') } = {}) {
  const provenanceFile = join(desktop, 'vendor', 'provenance.json');
  const previous = existsSync(provenanceFile) ? JSON.parse(readFileSync(provenanceFile, 'utf8')) : {};
  const next = { schema: 2 };
  const keys = only ? only : Object.keys(VENDORED);
  for (const [key, spec] of Object.entries(VENDORED)) {
    if (!keys.includes(key)) { next[key] = previous[key]; continue; }
    const source = spec.checkout(ws);
    const ref = refs[key] || previous[key]?.commit || spec.defaultRef;
    await run('git', ['fetch', '--quiet', 'origin'], { cwd: source, allowFailure: true });
    // Single-branch clones only track main; fetch a named origin/<branch> explicitly.
    const branch = /^origin\/(.+)$/.exec(ref)?.[1];
    if (branch) await run('git', ['fetch', '--quiet', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`], { cwd: source });
    const commit = await resolvePublishedCommit(source, ref);
    const destination = join(desktop, spec.target);
    log?.step(`desktop: ${spec.target} <- ${spec.repository} ${commit.slice(0, 7)} (${ref})`);
    // onnxruntime is not in the web archive; keep verified copies so the fetch below is offline.
    const ortSaved = key === 'web' && existsSync(join(destination, ORT_DIR)) ? mkdtempSync(join(tmpdir(), 'nyora-ort-')) : null;
    if (ortSaved) cpSync(join(destination, ORT_DIR), ortSaved, { recursive: true });
    await extract(source, commit, spec, destination);
    const entry = { repository: spec.repository, commit, paths: spec.paths.length ? spec.paths : ['.'] };
    if (key === 'web') {
      if (ortSaved) { cpSync(ortSaved, join(destination, ORT_DIR), { recursive: true }); rmSync(ortSaved, { recursive: true, force: true }); }
      // The commit's own fetch-ort.mjs re-verifies every file against its pinned SHA-256.
      const script = join(destination, '.fetch-ort.mjs');
      writeFileSync(script, await git(source, 'show', `${commit}:scripts/fetch-ort.mjs`));
      try { await run('node', [script], { cwd: destination }); } finally { rmSync(script, { force: true }); }
      entry.ort = 'web/vendor/ort: fetched and SHA-256 verified by the commit\'s scripts/fetch-ort.mjs';
    }
    entry.tree = await workingTreeHash(desktop, spec.target);
    next[key] = entry;
    log?.ok(`${spec.target}: tree ${entry.tree.slice(0, 12)}`);
  }
  writeFileSync(provenanceFile, JSON.stringify(next, null, 2) + '\n');
  return { provenanceFile: relative(ws, provenanceFile), provenance: next };
}
