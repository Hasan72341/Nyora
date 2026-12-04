"""Small structural mobile SDK fixtures. Class files and Mach-O slices have real binary headers."""
import io
import json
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
    code = bytes.fromhex("c0035fd6") if cpu == 0x100000c else bytes.fromhex("c3")
    name = b"\0_OBJC_CLASS_$_NyoraEngineNyoraNativeEngine\0"
    count = 6
    commands_size = len(command) + 2 * 152 + 72 + 24
    code_offset = 32 + commands_size
    class_offset = code_offset + len(code)
    symbol_offset = class_offset + 8
    string_offset = symbol_offset + 16
    def segment(seg, start, size, protection, sections):
        return (struct.pack("<II16sQQQQiiII", 0x19, 72 + len(sections), seg, start, size,
                            start, size, protection, protection, len(sections)//80, 0) + sections)
    def section(name, seg, start, size, flags=0):
        return struct.pack("<16s16sQQ8I", name, seg, start, size, start, 0, 0, 0, flags, 0, 0, 0)
    command += segment(b"__TEXT", 0, class_offset, 5, section(b"__text", b"__TEXT", code_offset, len(code), 0x80000400))
    command += segment(b"__DATA", class_offset, 8, 3, section(b"__objc_data", b"__DATA", class_offset, 8))
    command += segment(b"__LINKEDIT", symbol_offset, 16 + len(name), 1, b"")
    command += struct.pack("<6I", 2, 24, symbol_offset, 1, string_offset, len(name))
    header = struct.pack("<8I", 0xfeedfacf, cpu, 0, 6, count, len(command), 0, 0)
    symbol = struct.pack("<IBBHQ", 1, 15, 2, 0, class_offset)
    return header + command + code + bytes(8) + symbol + name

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
    for name in ["xyz/nyora/mobile/MobileEngine", "xyz/nyora/mobile/SourceRepository", "com/nyora/ios/engine/DataDrivenEngine", "app/nyora/data/engine/EngineRegistry"]:
        jar.writestr(name + ".class", classfile(name))
with zipfile.ZipFile(out / "nyora-engine.aar", "w") as aar:
    aar.writestr("AndroidManifest.xml", '<manifest package="xyz.nyora.mobile.engine"/>')
    aar.writestr("assets/nyora/source-policy.json", json.dumps({"schemaVersion":1,"mode":"repository-link","bundledCatalogue":False}))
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
