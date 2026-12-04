# Android source activation and iOS build injection

Android requires the user to add a source catalogue link in **Sources** before any online provider becomes available. Its APK/AAB includes the Kotlin engines and a distribution-policy marker, with no bundled catalogue or blocked-source JSON and no prefilled repository URL.

The link must serve the Nyora catalogue JSON format and a sibling `blocked-sources.json`. The native loader validates both downloads against the existing Android catalogue/engine gate, limits their size and duration, and saves them in one atomic private cache. The saved URL is checked at most once a day on foreground; **Refresh sources** checks immediately. Failed requests or writes preserve the last validated snapshot. **Remove repository** deactivates online providers while preserving library records and completed downloads.

iOS uses the source and blocked-source JSON from the pinned data checkout. The shared host's `generateIosBundledCatalogue` task generates Kotlin resources containing those documents, and the signed app includes the resulting framework. There is no iOS repository-link UI or native repository replacement route. Source/engine changes continue through the paired SDK and app pipeline to a new IPA.

A source link is configured on each Android device; it is separate from synced library preferences. The compiled SDK keeps its immutable source/host/compiler provenance, while the Android repository state records the actual linked catalogue and blocked-list hashes separately.

## SDK verification

- Published SDK compiler: `011c180836c03b8c63d388359debdef1d18678a9`.
- Source definitions: `a5640d5475897bc99d5797d51c410005aad7cf50`; shared host: `ce2c9de2e493590bd993f23c56d7f76fb3e3a3ec`.
- Original manifest SHA-256: `13fc096a55ff84c11ad42629303fad211d93d6fdb9c28be9ca04260294a78c3b`. Its `sourceDistribution` is Android `repository-link`, iOS `build-injected-json`.
- [SDK run 47324454446](https://github.com/Hasan72341/Nyora/actions/runs/47324454446) passed Android repository unit tests/build/archive validation, 16 JVM tests, six actual ARM iOS simulator tests, universal framework checks and publication of all four assets. Only the redundant unsigned feature-app continuation was cancelled afterward.
- The original AAR has one asset file: `assets/nyora/source-policy.json`. The AAR SHA-256 is `45c77266cb4186ca111737caf34a8fb72bed77af7c5d9caedf3df7148bed7c19`. New AAR/APK guards reject embedded source JSON; historical pinned SDK manifests remain installable.

## App verification

[Main run 47345597324](https://github.com/Hasan72341/Nyora/actions/runs/47345597324) passed all required jobs: 50 mobile tests, TypeScript, 42 compiler tests, both native builds/network policies, native reading gates, signing, verification and publication. App commit: `dd3b4216194ca38e59356268f03edbceea869d59`; common Android/iOS build: `96391465`.

The exact release-signed Android APK starts without a catalogue. Entering the link activates real sources; GuyaCubari browse and MangaDex filters, decoded reading, zoom/reset, bookmarks, downloads and disconnected restart pass. Removing the repository restores inactive Sources while downloaded reading still decodes. Additional review passed the whole journey at 320 dp and 393 dp in [47348270486](https://github.com/Hasan72341/Nyora/actions/runs/47348270486).

iOS confirms no repository-link field and immediate injected sources. Both sources, filters, actual image decoding, zoom/reset, bookmarking, downloads, persisted Page 1 and decoded downloaded reading after process restart pass.

The [published release](https://github.com/Hasan72341/Nyora/releases/tag/mobile-app-dd3b4216194ca38e59356268f03edbceea869d59-13fc096a55ff84c11ad42629303fad211d93d6fdb9c28be9ca04260294a78c3b) contains exactly `Nyora.apk`, `Nyora.aab`, `Nyora.ipa`, `engine-sdk.lock.json` and `SHA256SUMS`. CI downloads every final asset before publication. Independent checks match all five public GitHub asset digests/sizes and release checksums against original run artifacts and the downloaded checksum file; the published lock matches the original. All three binaries embed the original SDK manifest. The receipt records app inputs `78b8c611513e6a43d55e1eb9efaeae9eed6893c4`.

APK v2/v3 and AAB signatures verify against persistent RSA4096 certificate `9654d1114b7caffa7e5b6b22bca2fda8f8c29d80a25766a09fd1fb72662250c0`. The arm64 IPA passes strict recursive ad hoc signature verification for installer re-signing, with no device provisioning profile. Bundle ID and build number match Android; no store submission occurred. The exact ARM simulator archive is checksum-, commit-, SDK- and build-number-verified and staged without installation or activation.

[Watcher 47352280256](https://github.com/Hasan72341/Nyora/actions/runs/47352280256) passed and returned `Mobile reconciliation: done` against canonical source/host/compiler heads, published SDK and new app receipt. PR7 and follow-up PR8 are merged; receipt-only promotion does not rebuild the app.

## Regression evidence

The former APK fails the missing activation-field assertion on a real 320 dp device; the old compiler fails the embedded-catalogue regression. Native cache tests cover offline restore, failed-write preservation, invalid inputs, removal and stale-operation invalidation. Diagnostics use `warning` because the generic bridge reserves `error` for failed requests.

Two initial iOS attempts decoded the page but failed zoom: XCTest delivered synthetic taps 363–381 ms apart, beyond the former 350 ms window. Preserved traces/screenshots identify the timing failure. PR8 uses one 450 ms window for the pair and deferred single tap; fresh signed main passes the original zoom/reset and all subsequent assertions. No assertion was removed or older artifact relabeled. Maestro documents its requested [double-tap delay](https://docs.maestro.dev/reference/commands-available/doubletapon); native dispatch overhead is visible in XCTest logs.

References: [design](superpowers/specs/2026-12-04-platform-source-distribution.md), [plan](superpowers/plans/2026-12-04-platform-source-distribution.md), [Android loader](../nyora-engine/mobile/android/src/main/java/xyz/nyora/mobile/SourceRepository.kt), [Kotlin build injection](https://github.com/Nyora-Manga/nyora-shared-datadriven/blob/ce2c9de2e493590bd993f23c56d7f76fb3e3a3ec/build.gradle.kts). Local inspected specifications/source were used after Cognee indexing of the earlier design failed with an embedding error; no local model was started.

Private evidence: `~/.codex/artifacts/nyora-platform-source-distribution/`. Work remained headless; no desktop, Xcode or simulator activation.
