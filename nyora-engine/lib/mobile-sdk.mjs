import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const compilerRoot = fileURLToPath(new URL('../../', import.meta.url));
const compilerRevision = () => execFileSync('git', ['rev-parse','HEAD'], {cwd: compilerRoot, encoding: 'utf8'}).trim();
const archiveTool = fileURLToPath(new URL('../mobile/archives.py', import.meta.url));
const requirements = JSON.parse(readFileSync(new URL('../mobile/runtime.json', import.meta.url)));
const names = { android: 'nyora-engine.aar', ios: 'NyoraEngine.xcframework.zip' };
const sha = /^[0-9a-f]{64}$/;
const gitSha = /^[0-9a-f]{40}$/;
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => JSON.stringify(value, null, 2) + '\n';

function validatePins(pins) {
  for (const field of ['sourceCommit','hostCommit','compilerCommit','catalogueSha256','blockedSha256','patchesSha256']) {
    if (!(field.endsWith('Commit') ? gitSha : sha).test(pins?.[field] ?? '')) throw Error('Invalid provenance field ' + field);
  }
}

export function readPins(host, compiler) {
  const head = root => execFileSync('git', ['rev-parse','HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const data = join(host, 'data');
  // The host gitlink may intentionally point at an older data revision; record the actual checkout.
  for (const [root, paths] of [[data, ['.']], [host, ['src','testdata','build.gradle.kts','settings.gradle.kts','gradle.properties','gradle','gradlew']], [compiler, ['nyora-engine','packages/nyora-engine']]]) {
    const status = execFileSync('git', ['status','--porcelain','--',...paths], { cwd: root, encoding: 'utf8' }).trim();
    if (status) throw Error('Uncommitted SDK build inputs in ' + root + ': ' + status);
  }
  const hash = name => sha256(readFileSync(join(data, name)));
  return { sourceCommit: head(data), hostCommit: head(host), compilerCommit: head(compiler),
    catalogueSha256: hash('catalogue.json'), blockedSha256: hash('blocked-sources.json'), patchesSha256: hash('patches.json') };
}

function artifact(platform, file) {
  if (!Object.hasOwn(names, platform)) throw Error('Unknown platform ' + platform);
  const bytes = readFileSync(file);
  return { name: names[platform], bytes: bytes.length, sha256: sha256(bytes) };
}
export function sealArtifact({ platform, file, pins }) {
  validatePins(pins);
  execFileSync('python3', [archiveTool, platform, file, ...(platform === 'android' ? [pins.catalogueSha256, pins.blockedSha256, requirements.sourceDistribution.android] : [])], { stdio: 'pipe' });
  writeFileSync(file + '.json', json({ platform, provenance: pins, artifact: artifact(platform, file) }));
}
export function archiveFramework(dir, file) {
  execFileSync('python3', [archiveTool, 'pack', dir, file]);
}
export function assertReleasePins(provenance, expected) {
  validatePins(provenance);
  for (const [field, value] of Object.entries(expected)) {
    if (value !== undefined && provenance[field] !== value) throw Error('Release provenance mismatch for ' + field);
  }
}
function immutableWrite(path, bytes) {
  if (existsSync(path)) {
    if (sha256(readFileSync(path)) !== sha256(bytes)) throw Error('Immutable release file already exists: ' + path);
  } else writeFileSync(path, bytes, { flag: 'wx' });
}
export function packageSdk({ android, ios, out, baseUrl, expectedPins = {} }) {
  const dirty = execFileSync('git', ['status','--porcelain','--','nyora-engine','packages/nyora-engine'], {cwd:compilerRoot, encoding:'utf8'}).trim();
  if (dirty) throw Error('Uncommitted packaging inputs: ' + dirty);
  const artifacts = {};
  let provenance;
  for (const [platform, file] of Object.entries({ android, ios })) {
    const stamp = JSON.parse(readFileSync(file + '.json'));
    validatePins(stamp.provenance);
    if (provenance && !isDeepStrictEqual(provenance, stamp.provenance)) throw Error('Mixed SDK provenance');
    provenance = stamp.provenance;
    artifacts[platform] = artifact(platform, file);
    if (stamp.platform !== platform || !isDeepStrictEqual(artifacts[platform], stamp.artifact)) throw Error('Invalid ' + platform + ' build receipt');
  }
  assertReleasePins(provenance, { ...expectedPins, compilerCommit: compilerRevision() });
  if (expectedPins.compilerCommit && expectedPins.compilerCommit !== provenance.compilerCommit) throw Error('Requested compilerCommit mismatch');
  const manifest = { schemaVersion: 1, apiVersion: 1, provenance, ...requirements, artifacts };
  const manifestBytes = json(manifest);
  const lock = { schemaVersion: 1, manifestUrl: new URL('manifest.json', baseUrl).href, manifestSha256: sha256(manifestBytes) };
  mkdirSync(out, { recursive: true });
  for (const [platform, file] of Object.entries({ android, ios })) immutableWrite(join(out, names[platform]), readFileSync(file));
  immutableWrite(join(out, 'manifest.json'), manifestBytes);
  immutableWrite(join(out, 'engine-sdk.lock.json'), json(lock));
  return lock;
}
// Publish a local Maven module so Gradle follows transitive dependencies during AAR packaging.
function writeMavenModule(stage, manifest) {
  const version = manifest.artifacts.android.sha256;
  const dir = join(stage, 'maven/xyz/nyora/mobile-engine', version);
  mkdirSync(dir, { recursive: true });
  const stem = join(dir, 'mobile-engine-' + version);
  linkSync(join(stage, names.android), stem + '.aar');
  const dependencies = manifest.androidDependencies.map(coordinate => {
    const [group, name, release] = coordinate.split(':');
    return `<dependency><groupId>${group}</groupId><artifactId>${name}</artifactId><version>${release}</version><scope>compile</scope></dependency>`;
  });
  writeFileSync(stem + '.pom', `<project xmlns="http://maven.apache.org/POM/4.0.0"><modelVersion>4.0.0</modelVersion>
<groupId>xyz.nyora</groupId><artifactId>mobile-engine</artifactId><version>${version}</version>
<packaging>aar</packaging><dependencies>${dependencies.join('\n')}</dependencies></project>\n`);
}

async function download(url) {
  if (url.protocol === 'file:') return readFileSync(fileURLToPath(url));
  if (url.protocol !== 'https:') throw Error('SDK downloads require HTTPS or a local file');
  let downloadUrl = url;
  let headers;
  // Private GitHub releases require the authenticated assets API. Restrict credentials to api.github.com.
  const release = url.hostname === 'github.com' && url.pathname.match(/^\/([^/]+)\/([^/]+)\/releases\/download\/([^/]+)\/([^/]+)$/);
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (token && release) {
    const [, owner, repo, tag, name] = release;
    const endpoint = new URL(`https://api.github.com/repos/${owner}/${repo}/releases/tags/${tag}`);
    const auth = { Authorization: 'Bearer ' + token };
    const metadata = await fetch(endpoint, { headers: auth, signal: AbortSignal.timeout(30000) });
    if (!metadata.ok) throw Error('SDK release lookup failed: HTTP ' + metadata.status);
    const asset = (await metadata.json()).assets.find(asset => asset.name === decodeURIComponent(name));
    if (!asset || !Number.isSafeInteger(asset.id)) throw Error('SDK release asset unavailable: ' + name);
    downloadUrl = new URL(`https://api.github.com/repos/${owner}/${repo}/releases/assets/${asset.id}`);
    headers = { ...auth, Accept: 'application/octet-stream' };
  }
  const response = await fetch(downloadUrl, { headers, signal: AbortSignal.timeout(300000) });
  if (!response.ok) throw Error('SDK download failed: HTTP ' + response.status + ' ' + url.pathname);
  return Buffer.from(await response.arrayBuffer());
}
// Repeated installs verify archived inputs and reuse identical local content. Treat local modifications as a cache miss.
function matchesInstallation(stage, current) {
  try {
    for (const entry of readdirSync(stage, { withFileTypes: true })) {
      const expected = join(stage, entry.name);
      const existing = join(current, entry.name);
      const stat = lstatSync(existing);
      if (entry.isDirectory()) {
        if (!stat.isDirectory() || !matchesInstallation(expected, existing)) return false;
      } else if (!stat.isFile() || stat.mode !== lstatSync(expected).mode || sha256(readFileSync(expected)) !== sha256(readFileSync(existing))) return false;
    }
    return readdirSync(stage).length === readdirSync(current).length;
  } catch { return false; }
}
export async function installSdk(lock, destination, expectedPins = {}) {
  if (lock?.schemaVersion !== 1 || !sha.test(lock.manifestSha256)) throw Error('Invalid SDK lock');
  const url = new URL(lock.manifestUrl);
  const manifestBytes = await download(url);
  if (sha256(manifestBytes) !== lock.manifestSha256) throw Error('Manifest checksum mismatch');
  const manifest = JSON.parse(manifestBytes);
  assertReleasePins(manifest.provenance, expectedPins);
  if (manifest.schemaVersion !== 1 || manifest.apiVersion !== 1) throw Error('Unsupported mobile engine API');
  for (const key of Object.keys(requirements)) {
    if (key === 'sourceDistribution' && manifest[key] === undefined) continue; // Historical immutable SDKs.
    if (!isDeepStrictEqual(manifest[key], requirements[key])) throw Error('Incompatible SDK ' + key);
  }
  const vendor = resolve(destination);
  const store = join(dirname(vendor), '.' + basename(vendor) + '-releases');
  mkdirSync(store, { recursive: true });
  const stage = mkdtempSync(join(store, '.incoming-'));
  const link = vendor + '.' + randomUUID();
  let published = false;
  try {
    for (const [platform, name] of Object.entries(names)) {
      const item = manifest.artifacts?.[platform];
      if (item?.name !== name || !sha.test(item.sha256) || !Number.isSafeInteger(item.bytes) || item.bytes <= 0) throw Error('Invalid ' + platform + ' receipt');
      const bytes = await download(new URL(name, url));
      if (sha256(bytes) !== item.sha256 || bytes.length !== item.bytes) throw Error(platform + ' artifact checksum mismatch');
      const file = join(stage, name);
      writeFileSync(file, bytes);
      execFileSync('python3', [archiveTool, platform, file, ...(platform === 'ios' ? [stage] : [manifest.provenance.catalogueSha256, manifest.provenance.blockedSha256, manifest.sourceDistribution?.android ?? 'bundled'])], { stdio: 'pipe' });
      if (platform === 'ios') rmSync(file);
    }
    writeMavenModule(stage, manifest);
    writeFileSync(join(stage, 'manifest.json'), manifestBytes);
    writeFileSync(join(stage, 'engine-sdk.lock.json'), json(lock));
    if (matchesInstallation(stage, vendor)) return manifest;
    const release = join(store, lock.manifestSha256 + '-' + randomUUID());
    renameSync(stage, release);
    try {
      symlinkSync(release, link, 'dir');
      renameSync(link, vendor);
      published = true;
    } finally { if (!published) rmSync(release, { recursive: true, force: true }); }
  } finally {
    rmSync(link, { force: true });
    rmSync(stage, { recursive: true, force: true });
  }
  return manifest;
}
