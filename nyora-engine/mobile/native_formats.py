"""Validate the JVM classes and Apple slices an SDK consumer will compile and link."""
import plistlib
import re
import struct


def check_class(data, name):
    if len(data) < 24 or data[:4] != bytes.fromhex("cafebabe"):
        raise ValueError(f"Invalid class file: {name}")
    _, major, pool_size = struct.unpack_from(">HHH", data, 4)
    if not 45 <= major <= 61:
        raise ValueError(f"Unsupported class version {major}: {name}")
    lengths = {3:4, 4:4, 5:8, 6:8, 7:2, 8:2, 9:4, 10:4, 11:4, 12:4, 15:3, 16:2, 17:4, 18:4, 19:2, 20:2}
    offset, index = 10, 1
    pool = {}
    while index < pool_size:
        tag = data[offset]
        offset += 1
        if tag == 1:
            length = struct.unpack_from(">H", data, offset)[0]
            offset += 2
            pool[index] = data[offset:offset + length]
        else:
            length = lengths[tag]
            if tag == 7:
                pool[index] = struct.unpack_from(">H", data, offset)[0]
            if tag in (5, 6):
                index += 1
        index += 1
        offset += length
    _, this_class, _ = struct.unpack_from(">HHH", data, offset)
    if pool.get(pool.get(this_class)) != name.encode() or offset + 14 > len(data):
        raise ValueError(f"Wrong or truncated JVM class: {name}")


CPUS = {"arm64": 0x100000c, "x86_64": 0x1000007}

def dylib_cpu(data):
    magic, cpu, _, kind, count, size, _, _ = struct.unpack_from("<8I", data)
    if magic != 0xfeedfacf or kind != 6 or size + 32 > len(data) or count < 1:
        raise ValueError("Invalid Mach-O dynamic library")
    offset = 32
    install_name = None
    for _ in range(count):
        command, length = struct.unpack_from("<II", data, offset)
        if length < 8 or offset + length > 32 + size:
            raise ValueError("Invalid Mach-O load command")
        if command == 13:  # LC_ID_DYLIB
            name_offset = struct.unpack_from("<I", data, offset + 8)[0]
            install_name = bytes(data[offset + name_offset:offset + length]).split(b"\0")[0]
        offset += length
    if offset != 32 + size or not (install_name or b"").endswith(b"/NyoraEngine.framework/NyoraEngine"):
        raise ValueError("Invalid framework install name")
    return cpu


def check_binary(binary, archs):
    cpus = {CPUS[arch] for arch in archs}
    view = memoryview(binary)
    if len(cpus) == 1:
        actual = {dylib_cpu(view)}
    else:
        magic, count = struct.unpack_from(">II", view)
        if magic != 0xcafebabe or count != len(cpus):
            raise ValueError("Missing universal simulator binary")
        actual = set()
        for i in range(count):
            cpu, _, offset, size, _ = struct.unpack_from(">5I", view, 8 + i * 20)
            if offset < 8 + count*20 or offset + size > len(view) or cpu != dylib_cpu(view[offset:offset + size]):
                raise ValueError("Invalid simulator binary slice")
            actual.add(cpu)
    if cpus != actual:
        raise ValueError("Architecture mismatch in Mach-O framework")


def check_framework(archive):
    root = "NyoraEngine.xcframework/"
    info = plistlib.loads(archive.read(root + "Info.plist"))
    libraries = info.get("AvailableLibraries", [])
    expected = {"ios-arm64": ["arm64"], "ios-arm64_x86_64-simulator": ["arm64", "x86_64"]}
    if info.get("CFBundlePackageType") != "XFWK" or len(libraries) != 2 or set(expected) != {lib["LibraryIdentifier"] for lib in libraries}:
        raise ValueError("Invalid XCFramework library declarations")
    for lib in libraries:
        identifier = lib["LibraryIdentifier"]
        simulator = identifier.endswith("-simulator")
        if (lib.get("LibraryPath") != "NyoraEngine.framework" or lib.get("SupportedPlatform") != "ios"
            or sorted(lib.get("SupportedArchitectures", [])) != expected[identifier]
            or lib.get("SupportedPlatformVariant") != ("simulator" if simulator else None)):
            raise ValueError("Incorrect iOS slice declaration: " + identifier)
        folder = root + identifier + "/NyoraEngine.framework/"
        plist = plistlib.loads(archive.read(folder + "Info.plist"))
        if plist.get("CFBundlePackageType") != "FMWK" or plist.get("CFBundleExecutable") != "NyoraEngine":
            raise ValueError("Incorrect framework bundle metadata")
        header = archive.read(folder + "Headers/NyoraEngine.h")
        module = archive.read(folder + "Modules/module.modulemap")
        if (b"NyoraEngineNyoraNativeEngine" not in header or b"NyoraEngineNyoraHttpTransport" not in header
            or not re.search(rb'framework\s+module\s+"?NyoraEngine"?\s*\{', module)
            or not re.search(rb'umbrella\s+header\s+"NyoraEngine\.h"', module)):
            raise ValueError("Missing native module interface")
        check_binary(archive.read(folder + "NyoraEngine"), expected[identifier])
