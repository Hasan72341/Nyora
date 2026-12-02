"""Create reproducible framework ZIPs and safely inspect/extract native SDK artifacts."""
import hashlib
import io
import os
import shutil
import stat
import sys
import zipfile
from pathlib import Path, PurePosixPath
from native_formats import check_class, check_framework

operation, source, *args = sys.argv[1:]
if operation == "pack":
    root = Path(source)
    with zipfile.ZipFile(args[0], "w") as archive:
        for path in sorted(root.rglob("*")):
            if path.is_symlink():
                raise ValueError(f"Unexpected framework symlink: {path}")
            if path.is_file():
                name = path.relative_to(root.parent).as_posix()
                info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
                info.create_system = 3
                info.external_attr = (0o100755 if path.name == "NyoraEngine" else 0o100644) << 16
                info.compress_type = zipfile.ZIP_DEFLATED
                with archive.open(info, "w") as dest, path.open("rb") as src:
                    shutil.copyfileobj(src, dest)
    sys.exit()

required = {"AndroidManifest.xml", "classes.jar"} if operation == "android" else {
    "NyoraEngine.xcframework/Info.plist",
    *[f"NyoraEngine.xcframework/{s}/NyoraEngine.framework/NyoraEngine"
      for s in ("ios-arm64", "ios-arm64_x86_64-simulator")],
}
seen = set()
with zipfile.ZipFile(source) as archive:
    total = 0
    for member in archive.infolist():
        name = member.filename.rstrip("/")
        parts = PurePosixPath(name).parts
        mode = stat.S_IFMT(member.external_attr >> 16)
        total += member.file_size
        if (not parts or str(PurePosixPath(name)) != name or parts[0].startswith("/")
            or "\\" in name or ":" in name or ".." in parts or name.casefold() in seen
            or mode not in (0, stat.S_IFDIR, stat.S_IFREG)
            or total > 2 * 1024**3 or len(seen) >= 100000):
            raise ValueError(f"Unsafe or oversized archive entry: {name}")
        if operation == "ios" and parts[0] != "NyoraEngine.xcframework":
            raise ValueError(f"Unexpected framework entry: {name}")
        seen.add(name.casefold())
        if member.is_dir():
            continue
        if member.file_size:
            required.discard(name)
        if operation == "ios" and args:
            target = Path(args[0]).joinpath(*parts)
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(member) as src, target.open("xb") as dest:
                shutil.copyfileobj(src, dest)
            os.chmod(target, 0o755 if target.name == "NyoraEngine" else 0o644)
    if required:
        raise ValueError(f"Missing {operation} entries: {sorted(required)}")

    if operation == "android":
        if len(args) != 2:
            raise ValueError("Both Android bundled resource digests are required")
        for resource, digest in zip(("catalogue.json", "blocked-sources.json"), args):
            if hashlib.sha256(archive.read("assets/nyora/" + resource)).hexdigest() != digest:
                raise ValueError(f"Android bundled resource checksum mismatch: {resource}")
        with zipfile.ZipFile(io.BytesIO(archive.read("classes.jar"))) as classes:
            for name in ("xyz/nyora/mobile/MobileEngine", "com/nyora/ios/engine/DataDrivenEngine", "app/nyora/data/engine/EngineRegistry"):
                if name + ".class" not in classes.namelist():
                    raise ValueError(f"Missing Android engine class: {name}")
                check_class(classes.read(name + ".class"), name)
    else:
        check_framework(archive)
