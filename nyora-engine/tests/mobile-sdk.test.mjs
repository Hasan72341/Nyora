import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { packageSdk, installSdk, sha256, sealArtifact } from '../lib/mobile-sdk.mjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'nyora-sdk-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const pins = { sourceCommit: 'a'.repeat(40), hostCommit: 'b'.repeat(40), compilerCommit: execFileSync('git', ['rev-parse','HEAD'], {cwd:fileURLToPath(new URL('../../',import.meta.url)), encoding:'utf8'}).trim(),
    catalogueSha256: sha256('fixture'), blockedSha256: sha256('fixture'), patchesSha256: '3'.repeat(64) };
  const out = join(dir, 'release');
  const vendor = join(dir, 'vendor');
  mkdirSync(out);
  const archive = (name, entries) => {
    const path = join(dir, name);
    execFileSync('python3', ['-c', [
      'import json,sys,zipfile',
      'with zipfile.ZipFile(sys.argv[1],"w") as archive:',
      ' for entry in json.loads(sys.argv[2]): archive.writestr(entry,"fixture")',
    ].join('\n'), path, JSON.stringify(entries)]);
    return path;
  };
  execFileSync('python3', [fileURLToPath(new URL('./mobile-fixtures.py', import.meta.url)), dir]);
  const android = join(dir, 'nyora-engine.aar');
  const ios = join(dir, 'NyoraEngine.xcframework.zip');
  const seal = (platform, file, provenance = pins) => sealArtifact({ platform, file, pins: provenance });
  const bundle = () => packageSdk({ android, ios, out, baseUrl: pathToFileURL(out + '/').href });
  seal('android', android);
  seal('ios', ios);
  return { dir, out, vendor, pins, android, ios, archive, seal, bundle };
}

test('complete immutable release installs both artifacts and exact metadata; resolving twice is safe', async t => {
  const f = fixture(t);
  const lock = f.bundle();
  assert.deepEqual(f.bundle(), lock);
  await installSdk(lock, f.vendor);
  const initial = realpathSync(f.vendor);
  await installSdk(lock, f.vendor);
  assert.equal(realpathSync(f.vendor), initial);
  const meta = JSON.parse(readFileSync(join(f.vendor, 'manifest.json')));
  assert.deepEqual(meta.provenance, f.pins);
  assert.equal(meta.apiVersion, 1);
  const version = meta.artifacts.android.sha256;
  const module = join(f.vendor, 'maven/xyz/nyora/mobile-engine', version, 'mobile-engine-' + version);
  assert.match(readFileSync(module + '.pom', 'utf8'), /<artifactId>jsoup<\/artifactId>/);
  assert.deepEqual(readFileSync(module + '.aar'), readFileSync(f.android));
  assert.ok(meta.androidDependencies.some(dep => dep.startsWith('org.jsoup:jsoup:')));
  assert.deepEqual(readFileSync(join(f.vendor, 'nyora-engine.aar')), readFileSync(f.android));
  assert.equal(readFileSync(join(f.vendor,'NyoraEngine.xcframework/ios-arm64/NyoraEngine.framework/NyoraEngine')).readUInt32LE(0), 0xfeedfacf);
});

test('packaging refuses missing and mixed provenance before producing a lock', t => {
  const f = fixture(t);
  f.seal('ios', f.ios, { ...f.pins, hostCommit: 'd'.repeat(40) });
  assert.throws(f.bundle, /provenance/i);
  f.seal('ios', f.ios);
  f.seal('android', f.android, { ...f.pins, catalogueSha256: '0'.repeat(64) });
  assert.throws(f.bundle, /provenance/);
  f.seal('android', f.android);
  rmSync(f.ios + '.json');
  assert.throws(f.bundle);
  assert.throws(() => f.seal('android', f.android, { ...f.pins, compilerCommit: 'main' }), /compilerCommit/);
});

test('failed manifest and artifact verification preserve current installation', async t => {
  const f = fixture(t);
  const lock = f.bundle();
  await installSdk(lock, f.vendor);
  const original = readFileSync(join(f.vendor, 'manifest.json'));
  await assert.rejects(installSdk({ ...lock, manifestSha256: 'f'.repeat(64) }, f.vendor), /manifest/i);
  writeFileSync(join(f.out, 'nyora-engine.aar'), 'corrupt');
  await assert.rejects(installSdk(lock, f.vendor), /android|nyora-engine.aar/i);
  assert.deepEqual(readFileSync(join(f.vendor, 'manifest.json')), original);
  assert.deepEqual(readFileSync(join(f.vendor, 'nyora-engine.aar')), readFileSync(f.android));
});

test('missing simulator slice and unsafe archive paths fail before install', async t => {
  const f = fixture(t);
  const lock = f.bundle();
  await installSdk(lock, f.vendor);
  // Model a corrupt publisher with a valid checksum, including after archive extraction.
  for (const entries of [['NyoraEngine.xcframework/Info.plist'], ['../escaped']]) {
    const file = f.archive('bad.zip', entries);
    const changed = JSON.parse(readFileSync(join(f.out, 'manifest.json')));
    changed.artifacts.ios.sha256 = sha256(readFileSync(file));
    changed.artifacts.ios.bytes = readFileSync(file).length;
    writeFileSync(join(f.out, changed.artifacts.ios.name), readFileSync(file));
    const manifest = JSON.stringify(changed);
    writeFileSync(join(f.out, 'manifest.json'), manifest);
    await assert.rejects(installSdk({ ...lock, manifestSha256: sha256(manifest) }, f.vendor));
    assert.deepEqual(JSON.parse(readFileSync(join(f.vendor, 'manifest.json'))).provenance, f.pins);
  }
});

test('validly hashed but incomplete frameworks and malformed class files preserve the active SDK', async t => {
  const f = fixture(t);
  const lock = f.bundle();
  await installSdk(lock, f.vendor);
  const original = realpathSync(f.vendor);
  for (const [platform, source, entry, replace] of [
    ['ios', f.ios, 'ios-arm64/NyoraEngine.framework/Modules/module.modulemap', false],
    ['ios', f.ios, 'ios-arm64/NyoraEngine.framework/NyoraEngine', true],
    ['ios', f.ios, 'ios-arm64/NyoraEngine.framework/NyoraEngine', 'truncated'],
    ['ios', f.ios, 'ios-arm64/NyoraEngine.framework/NyoraEngine', 'wrong-platform'],
    ['ios', f.ios, 'ios-arm64/NyoraEngine.framework/NyoraEngine', 'missing-export'],
    ['android', f.android, 'classes.jar', true],
  ]) {
    const file = join(f.dir, 'malformed.zip');
    execFileSync('python3', ['-c', [
      'import io,struct,sys,zipfile',
      'source,out,entry,replace=sys.argv[1:]',
      'with zipfile.ZipFile(source) as src, zipfile.ZipFile(out,"w") as dest:',
      ' for name in src.namelist():',
      '  data=src.read(name)',
      '  if name.endswith(entry):',
      '   if replace=="false": continue',
      '   if entry=="classes.jar":',
      '    buf=io.BytesIO()',
      '    with zipfile.ZipFile(io.BytesIO(data)) as old, zipfile.ZipFile(buf,"w") as new:',
      '     for cls in old.namelist(): new.writestr(cls,b"broken" if cls.endswith("MobileEngine.class") else old.read(cls))',
      '    data=buf.getvalue()',
      '   elif replace=="truncated": data=data[:32+struct.unpack_from("<I",data,20)[0]]',
      '   elif replace=="wrong-platform": data=data.replace(struct.pack("<3I",50,24,2),struct.pack("<3I",50,24,7))',
      '   elif replace=="missing-export": data=data.replace(b"NyoraEngineNyoraNativeEngine",b"NyoraEngineNyoraNonexistentX")',
      '   else: data=b"broken"',
      '  dest.writestr(name,data)',
    ].join('\n'), source,file,entry,String(replace)]);
    const manifest = JSON.parse(readFileSync(join(f.vendor,'manifest.json')));
    const bytes = readFileSync(file);
    Object.assign(manifest.artifacts[platform], {sha256:sha256(bytes), bytes:bytes.length});
    writeFileSync(join(f.out, manifest.artifacts[platform].name), bytes);
    const text = JSON.stringify(manifest);
    writeFileSync(join(f.out,'manifest.json'), text);
    await assert.rejects(installSdk({...lock, manifestSha256:sha256(text)}, f.vendor));
    assert.equal(realpathSync(f.vendor), original);
    writeFileSync(join(f.out, manifest.artifacts[platform].name), readFileSync(source));
  }
});

test('packager verifies its own compiler and the workflow-selected revisions', t => {
  const f = fixture(t);
  const wrong = {...f.pins, compilerCommit:'e'.repeat(40)};
  f.seal('ios', f.ios, wrong);
  f.seal('android', f.android, wrong);
  assert.throws(f.bundle, /compilerCommit/);
  f.seal('ios', f.ios);
  f.seal('android', f.android);
  assert.throws(() => packageSdk({...f, baseUrl: pathToFileURL(f.out + '/').href, expectedPins: {hostCommit:'e'.repeat(40)}}), /hostCommit/);
});

test('release promotion resumes an interrupted draft and never modifies published assets', async t => {
  const f = fixture(t);
  const tag = 'mobile-sdk-' + [f.pins.sourceCommit, f.pins.hostCommit, f.pins.compilerCommit].join('-');
  const baseUrl = 'https://github.com/owner/repo/releases/download/' + tag + '/';
  const lock = packageSdk({...f, baseUrl});
  const bin = join(f.dir, 'bin');
  mkdirSync(bin);
  const uploaded = join(f.dir, 'remote');
  mkdirSync(uploaded);
  const script = `#!/usr/bin/env node
const fs = require('node:fs'), p = require('node:path');
const [,cmd,tag,...args] = process.argv.slice(2);
const root = process.env.TEST_RELEASE, assets = p.join(root,'remote'), state = p.join(root,'state.json');
const read = () => JSON.parse(fs.readFileSync(state));
const save = s => fs.writeFileSync(state, JSON.stringify(s));
switch (cmd) {
 case 'create': save({isDraft:true,body:args[args.indexOf('--notes')+1]}); break;
 case 'view': if(!fs.existsSync(state)) process.exit(1);
   console.log(JSON.stringify({...read(),assets:fs.readdirSync(assets).map(name=>({name,state:'uploaded'}))})); break;
 case 'upload':
   for (const src of args) {
     const dest=p.join(assets,p.basename(src));
     if (fs.existsSync(dest)) process.exit(18);
     fs.copyFileSync(src,dest);
     if (!fs.existsSync(p.join(root,'interrupt'))) {fs.writeFileSync(p.join(root,'interrupt'),'1');process.exit(17);}
   }
   break;
 case 'download': for (const name of fs.readdirSync(assets)) fs.copyFileSync(p.join(assets,name),p.join(args[args.indexOf('--dir')+1],name)); break;
 case 'edit': save({...read(),isDraft:false}); break;
 default: process.exit(2);
}
`;
  writeFileSync(join(bin, 'gh'), script, {mode:0o755});
  const program = fileURLToPath(new URL('../lib/mobile-publish.mjs', import.meta.url));
  const env = {...process.env, TEST_RELEASE:f.dir, PATH:bin+':'+process.env.PATH, GITHUB_SERVER_URL:'https://github.com', GITHUB_REPOSITORY:'owner/repo'};
  const publish = () => execFileSync(process.execPath, [program,f.out,tag,'42', f.pins.sourceCommit,f.pins.hostCommit,f.pins.compilerCommit], {env,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  assert.throws(publish);
  assert.equal(JSON.parse(readFileSync(join(f.dir,'state.json'))).isDraft, true);
  assert.equal(publish(), lock.manifestSha256);
  assert.equal(JSON.parse(readFileSync(join(f.dir,'state.json'))).isDraft, false);
  assert.equal(publish(), lock.manifestSha256);
  writeFileSync(join(uploaded,'nyora-engine.aar'), 'damaged');
  assert.throws(publish);
  assert.equal(readFileSync(join(uploaded,'nyora-engine.aar'),'utf8'), 'damaged');
  // A valid rebuild of the same pins still cannot change the digest originally published for this tag.
  const target = join(uploaded, 'nyora-engine.aar');
  copyFileSync(f.android, target);
  execFileSync('python3',['-c','import zipfile,sys; z=zipfile.ZipFile(sys.argv[1],"a"); z.comment=b"rebuild"; z.close()',target]);
  const replacement = JSON.parse(readFileSync(join(uploaded,'manifest.json')));
  const aar = readFileSync(target);
  Object.assign(replacement.artifacts.android, {sha256:sha256(aar),bytes:aar.length});
  const text = JSON.stringify(replacement);
  writeFileSync(join(uploaded, 'manifest.json'), text);
  writeFileSync(join(uploaded, 'engine-sdk.lock.json'), JSON.stringify({...lock,manifestSha256:sha256(text)}));
  assert.throws(publish, /published manifest digest/i);
});

test('uncommitted runtime declarations cannot be attributed to a committed compiler', async t => {
  const f = fixture(t);
  const checkout = join(f.dir,'compiler-checkout');
  const root = fileURLToPath(new URL('../../',import.meta.url));
  execFileSync('git', ['clone','--shared','--quiet','--no-checkout',root,checkout]);
  execFileSync('git',['checkout','--quiet','HEAD','--','nyora-engine'],{cwd:checkout});
  const runtime = join(checkout,'nyora-engine/mobile/runtime.json');
  const declaration = JSON.parse(readFileSync(runtime));
  declaration.androidDependencies.push('invalid:uncommitted:1.0');
  writeFileSync(runtime, JSON.stringify(declaration));
  const {packageSdk: dirtyPackager} = await import(pathToFileURL(join(checkout, 'nyora-engine/lib/mobile-sdk.mjs')));
  assert.throws(() => dirtyPackager({...f, baseUrl:pathToFileURL(f.out+'/').href}), /uncommitted packaging/i);
});

test('rejecting valid artifact bytes under a different release tag preserves the installed SDK and app lock', async t => {
  const f = fixture(t);
  const old = f.bundle();
  await installSdk(old, f.vendor);
  const initial = realpathSync(f.vendor), appLock = join(f.dir, 'app-sdk.lock.json');
  const previous = JSON.stringify(old);
  writeFileSync(appLock,previous);
  const manifest = JSON.parse(readFileSync(join(f.out,'manifest.json')));
  manifest.provenance.hostCommit='c'.repeat(40);
  const changed=JSON.stringify(manifest);
  writeFileSync(join(f.out,'manifest.json'),changed);
  const {selectAppSdk}=await import('../../nyora-mobile/scripts/resolve.mjs');
  const tag=['mobile-sdk',f.pins.sourceCommit,f.pins.hostCommit,f.pins.compilerCommit].join('-');
  await assert.rejects(selectAppSdk({lockPath:appLock,vendor:f.vendor,candidate:f.out,repo:'owner/repo',tag,sha:sha256(changed)}),/provenance|mismatch/i);
  assert.equal(realpathSync(f.vendor),initial);
  assert.equal(readFileSync(appLock,'utf8'),previous);
});


test('link-activated Android SDK refuses embedded source definitions', t => {
  const f = fixture(t);
  const embedded = join(f.dir, 'embedded.aar');
  execFileSync('python3', ['-c', [
    'import sys,zipfile',
    'with zipfile.ZipFile(sys.argv[1]) as src, zipfile.ZipFile(sys.argv[2], "w") as out:',
    ' for name in src.namelist():',
    '  if name not in ("assets/nyora/catalogue.json", "assets/nyora/blocked-sources.json"): out.writestr(name,src.read(name))',
    ' out.writestr("assets/nyora/catalogue.json","fixture")',
    ' out.writestr("assets/nyora/blocked-sources.json","fixture")',
  ].join('\n'), f.android, embedded]);
  assert.throws(() => f.seal('android', embedded), /must not bundle source definitions/);
});


test('historical bundled SDK manifests remain installable without relaxing new linked releases', async t => {
  const f = fixture(t);
  const lock = f.bundle();
  const manifest = JSON.parse(readFileSync(join(f.out, 'manifest.json')));
  const legacy = join(f.dir, 'legacy.aar');
  execFileSync('python3', ['-c', [
    'import sys,zipfile',
    'with zipfile.ZipFile(sys.argv[1]) as src, zipfile.ZipFile(sys.argv[2], "w") as out:',
    ' for name in src.namelist():',
    '  if name!="assets/nyora/source-policy.json": out.writestr(name,src.read(name))',
    ' out.writestr("assets/nyora/catalogue.json","fixture")',
    ' out.writestr("assets/nyora/blocked-sources.json","fixture")',
  ].join('\n'), f.android, legacy]);
  const bytes = readFileSync(legacy);
  delete manifest.sourceDistribution;
  Object.assign(manifest.artifacts.android, {bytes:bytes.length, sha256:sha256(bytes)});
  writeFileSync(join(f.out, manifest.artifacts.android.name), bytes);
  const text = JSON.stringify(manifest);
  writeFileSync(join(f.out, 'manifest.json'), text);
  await installSdk({...lock, manifestSha256:sha256(text)}, f.vendor);
  assert.deepEqual(readFileSync(join(f.vendor, 'nyora-engine.aar')), bytes);
  assert.throws(() => f.seal('android', legacy), /must not bundle source definitions/);
});
