"""Check the network policy embedded in an Android release APK or an iOS .app."""
import argparse
import plistlib
import re
import subprocess
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("artifact", type=Path)
parser.add_argument("--aapt2", default="aapt2")
args = parser.parse_args()
if args.artifact.suffix == ".app":
    with (args.artifact / "Info.plist").open("rb") as plist:
        ats = plistlib.load(plist)["NSAppTransportSecurity"]
    assert ats["NSAllowsArbitraryLoads"] is True, ats
    for override in ("NSAllowsLocalNetworking", "NSAllowsArbitraryLoadsForMedia", "NSAllowsArbitraryLoadsInWebContent"):
        assert override not in ats, ats
    print("Compiled app ATS permits source HTTP:", ats)
else:
    def dump(*options):
        return subprocess.check_output([args.aapt2, "dump", *options, args.artifact], text=True)

    resources = dump("resources")
    resource = re.search(r"resource (0x[0-9a-f]+) xml/nyora_source_network\s+\(\) \(file\) (\S+) type=XML", resources)
    assert resource, "Missing compiled network security resource"
    manifest = dump("xmltree", "--file", "AndroidManifest.xml")
    assert re.search(r":networkSecurityConfig\([^)]*\)=@" + resource[1] + r"\b", manifest), "Manifest does not select source policy"
    policy = dump("xmltree", "--file", resource[2])
    assert "E: base-config" in policy and re.search(r'cleartextTrafficPermitted="?true\b', policy), policy
    assert "E: trust-anchors" in policy and re.findall(r'A: src="([^"]+)"', policy) == ["system"], policy
    print("Compiled APK selects", resource[2], "with HTTP support and Android system trust anchors.")
