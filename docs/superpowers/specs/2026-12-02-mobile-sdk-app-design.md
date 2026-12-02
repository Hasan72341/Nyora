# Nyora mobile SDK and app

The user approved this design in conversation and requested implementation, SDK first then app. The new app shares React Native screens across Android/iOS, uses current web mobile presentation as its visual reference and native Android behaviours as its feature reference. Sources execute locally in the canonical Kotlin engines. iOS uses Kotlin/Native, including device and simulator slices, built in nyora-shared-datadriven.

## SDK boundary

Extend nyora-engine with a mobile SDK build/package/resolve path. Package Android's parsers plus the shared request dispatcher as a standalone Android library with explicit dependency metadata. Build from pinned canonical engine and shared-host revisions; do not copy individual parser implementations. Reuse the existing Kotlin/Native XCFramework. A release manifest records source, host and compiler commits, protocol version, catalogue/blocked-list/patch hashes, checksums, runtime requirements and all artifacts. Reject mixed revisions, missing platforms and corrupt artifacts before installing anything. Installation must be staged and atomic, preserve an existing working SDK on failure, and constrain archive extraction to its destination. Versioned release assets are immutable; never resolve an unpinned latest binary.

Expose one @nyora/engine Expo native module with a typed async TypeScript interface. Kotlin and Swift call the same helper-shaped request contract. Native transport owns cookies, source headers, verification sessions, bounded concurrency and downloaded image bytes. Expose engine provenance for app/CI verification. Configure Gradle, podspec, autolinking and platform settings reproducibly; generated native projects are disposable. Source networking must not silently route to the hosted helper. Keep account sync a separate service.

## App boundary

Create nyora-mobile as the new app, retaining the prior nyora-react-native experiment unchanged. Reuse audited features from that experiment where useful, rebuilding its native integration around the SDK and deleting copied parser/TS special-case paths from the new app. Screens follow the current rose, flat web mobile design and standard layout; no Glass setting. Core journeys are onboarding/guest, source catalogue and search, details/chapters, paged/webtoon reader, favourites/history, settings, durable progress and managed local chapter files/cache. Existing sync/backup identity and wire contracts must be preserved; do not advertise unimplemented capabilities or introduce incompatible backups.

## Pipeline and verification

Source change -> validate pinned definitions/patches -> build both engines -> publish one checked SDK -> update app lock -> generate native projects -> build/test both apps -> publish app artifacts. Never claim app publication after engine compilation alone. New native code needs new APK/IPA builds. Shared UI updates affect both mobile platforms; reference web edits do not automatically convert to React Native.

Use existing GitHub compiler workflow and personal cloud-run runner for heavy checks, never the Mac/inf CPUs. Keep builds reproducible with committed dependency locks. Focused tests cover manifest mismatch, corruption, source identities, request/error mapping, preservation on failed installation, native configuration and source-reading flows. Native build and device/simulator evidence are required before claiming runtime success. Existing client profiles and dirty working checkouts remain untouched. A failure blocks promotion and retains the previous working release.
