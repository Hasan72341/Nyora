#!/usr/bin/env python3
"""Package the tested device build for a sideloading installer to re-sign."""
import pathlib
import plistlib
import shutil
import subprocess
import sys
import tempfile

source, output = (pathlib.Path(p).resolve() for p in sys.argv[1:])
with (source / 'Info.plist').open('rb') as f:
    info = plistlib.load(f)
if info.get('CFBundleIdentifier') != 'xyz.nyora.reader.mobile' or 'iPhoneOS' not in info.get('CFBundleSupportedPlatforms', []):
    raise SystemExit('Expected the Nyora iOS device build, not a simulator application')
output.parent.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory(prefix='nyora-sideload-') as temporary:
    payload = pathlib.Path(temporary) / 'Payload'
    app = payload / 'Nyora.app'
    shutil.copytree(source, app, symlinks=True)
    for path in sorted(app.rglob('*'), key=lambda p: len(p.parts), reverse=True):
        if path.name == '_CodeSignature' and path.is_dir():
            shutil.rmtree(path)
        elif path.name == 'embedded.mobileprovision':
            path.unlink()
    targets = [p for p in app.rglob('*') if not p.is_symlink() and
               ((p.is_dir() and p.suffix in ('.framework', '.appex', '.app')) or p.suffix == '.dylib')]
    for path in sorted(targets, key=lambda p: len(p.parts), reverse=True) + [app]:
        subprocess.run(['codesign', '--force', '--sign', '-', '--timestamp=none',
                        '--generate-entitlement-der', str(path)], check=True)
    subprocess.run(['codesign', '--verify', '--deep', '--strict', str(app)], check=True)
    subprocess.run(['ditto', '-c', '-k', '--keepParent', str(payload), str(output)], check=True)
print('Ad hoc signed IPA prepared; the sideloading installer must re-sign it for the device:', output)
