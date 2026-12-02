"""Small structural mobile SDK fixtures. Class files and Mach-O slices have real binary headers."""
import io
import plistlib
import struct
import sys
import zipfile
from pathlib import Path

out = Path(sys.argv[1])
def classfile(name):
    def utf(value):
        return b"\x01" + struct.pack(">H", len(value)) + value
    # A public Object subclass without fields or methods.
    return (bytes.fromhex("cafebabe0000003d0005") + utf(name.encode()) + bytes.fromhex("070001")
            + utf(b"java/lang/Object") + bytes.fromhex("0700030021000200040000000000000000"))

def dylib(cpu, platform):
    name = b"@rpath/NyoraEngine.framework/NyoraEngine\0"
    size = (24 + len(name) + 7) & ~7
    command = struct.pack("<6I", 13, size, 24, 0, 0, 0) + name.ljust(size - 24, b"\0")
    command += struct.pack("<6I", 50, 24, platform, 0, 0, 0)
    return struct.pack("<8I", 0xfeedfacf, cpu, 0, 6, 2, len(command), 0, 0) + command

cpus = {"arm64": 0x100000c, "x86_64": 0x1000007}
def fat(slices):
    data = bytearray(struct.pack(">2I", 0xcafebabe, len(slices)))
    offset = 8 + 20 * len(slices)
    for cpu, binary in slices:
        data.extend(struct.pack(">5I", cpu, 0, offset, len(binary), 0))
        offset += len(binary)
    return bytes(data) + b"".join(binary for cpu, binary in slices)

classes = io.BytesIO()
with zipfile.ZipFile(classes, "w") as jar:
    for name in ["xyz/nyora/mobile/MobileEngine", "com/nyora/ios/engine/DataDrivenEngine", "app/nyora/data/engine/EngineRegistry"]:
        jar.writestr(name + ".class", classfile(name))
with zipfile.ZipFile(out / "nyora-engine.aar", "w") as aar:
    aar.writestr("AndroidManifest.xml", '<manifest package="xyz.nyora.mobile.engine"/>')
    for resource in ("catalogue.json", "blocked-sources.json"):
        aar.writestr("assets/nyora/" + resource, "fixture")
    aar.writestr("classes.jar", classes.getvalue())

root = "NyoraEngine.xcframework/"
with zipfile.ZipFile(out / "NyoraEngine.xcframework.zip", "w") as archive:
    libraries = []
    for identifier, archs in [("ios-arm64", ["arm64"]), ("ios-arm64_x86_64-simulator", ["arm64", "x86_64"])]:
        lib = {"LibraryIdentifier":identifier, "SupportedPlatform":"ios", "SupportedArchitectures":archs, "LibraryPath":"NyoraEngine.framework"}
        platform = 2
        if len(archs) > 1:
            lib["SupportedPlatformVariant"] = "simulator"
            platform = 7
        libraries.append(lib)
        prefix = root + identifier + "/NyoraEngine.framework/"
        slices = [(cpus[arch], dylib(cpus[arch], platform)) for arch in archs]
        archive.writestr(prefix + "NyoraEngine", fat(slices) if len(slices)>1 else slices[0][1])
        archive.writestr(prefix + "Info.plist", plistlib.dumps({"CFBundleExecutable":"NyoraEngine", "CFBundlePackageType":"FMWK"}))
        archive.writestr(prefix + "Headers/NyoraEngine.h", "@protocol NyoraEngineNyoraHttpTransport;\n@interface NyoraEngineNyoraNativeEngine : NSObject\n@end")
        archive.writestr(prefix + "Modules/module.modulemap", 'framework module NyoraEngine { umbrella header "NyoraEngine.h" export * }')
    archive.writestr(root + "Info.plist", plistlib.dumps({"CFBundlePackageType":"XFWK", "AvailableLibraries":libraries}))
