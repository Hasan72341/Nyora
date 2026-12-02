# Nyora mobile verification — 2 December 2026

One React Native application consumes `@nyora/engine` on Android and iOS. Android runs the canonical Kotlin engine in an AAR; iOS runs its Kotlin/Native XCFramework. The app uses native engine sessions for source requests and image files.

## Immutable SDK inputs

| Input | Revision |
| --- | --- |
| Source definitions | `a5640d5475897bc99d5797d51c410005aad7cf50` |
| Shared host | `42af3d7b1274bae46eaa84bfc3bab5441b6edb74` |
| Compiler | `6cc123ab082687b6df37f4dc2e22fe443fef896e` |
| SDK manifest SHA-256 | `7a2cce95eadf2b75ba69cbb0795b7dce1082f386d4a7787d77ffd2e67283ebfb` |

The published private SDK prerelease contains the Android AAR, universal iOS XCFramework archive, manifest and portable lock. All four assets were downloaded and compared with the original bytes. Both shipping app builds embed this manifest. App runtime code is unchanged since `6cc123a`; later commits update the release lock, workflow prerequisites, smoke harness and captured CocoaPods lock.

## Cloud evidence

| Check | Evidence |
| --- | --- |
| App behaviour and compiler regressions | [46914879387](https://github.com/hasanraza504/personal-cloud-runner/actions/runs/46914879387) at `5012c61`: 15 app tests, TypeScript, 39 compiler tests |
| Shared request body compatibility | [46890134214](https://github.com/hasanraza504/personal-cloud-runner/actions/runs/46890134214): two genuine OkHttp multipart/form comparisons |
| Android SDK | [46891434927](https://github.com/hasanraza504/personal-cloud-runner/actions/runs/46891434927): AAR build and native receipt |
| iOS SDK | [46891436363](https://github.com/hasanraza504/personal-cloud-runner/actions/runs/46891436363): JVM fixtures, device/universal simulator framework, four simulator tests |
| Android application build | [46900142942](https://github.com/hasanraza504/personal-cloud-runner/actions/runs/46900142942): shipping and probe APKs compiled; compiled network policy passed; emulator lacked host libpulse |
| iOS application build and reading | [46900140071](https://github.com/hasanraza504/personal-cloud-runner/actions/runs/46900140071): device/simulator builds and compiled ATS passed; real source reading/bookmark/download/relaunch passed; HTTP smoke stopped at system deep-link confirmation |

### Native runtime acceptance

- [iOS 46910165814](https://github.com/hasanraza504/personal-cloud-runner/actions/runs/46910165814) **passed** on iPhone 17 Pro / iOS 26.5: live MangaDex catalogue → popular → details → chapter → native image decode → bookmark → save chapter → restart → persisted bookmark and downloaded image decode. The HTTP probe confirmed the system Open alert, fetched the qualified HTTP fixture with status 200 and decoded the image through the native SDK.
- [Android 46913889744](https://github.com/hasanraza504/personal-cloud-runner/actions/runs/46913889744) **passed reading and offline flows** on API 35 x86_64: the same live source journey, bookmark, saved chapter and restart, with both emulator networks disabled and the disconnected state asserted. Its HTTP subtest failed because a launcher start delivered VIEW before React Native existed; the server received no request. A test-only cold-start correction is committed at `69f7888`.
- [Android HTTP 46915665652](https://github.com/hasanraza504/personal-cloud-runner/actions/runs/46915665652) **passed** with the same original APK and immutable SDK. Cold-starting VIEW reached the probe, the server recorded GET /icon.png with status 200, and native Image.onLoad confirmed decoding.

Focused tests reuse the exact compiled apps, verify their artifact SHA-256 and embedded manifest, and run updated smoke scripts. An isolated verification entry exposes the local HTTP-image probe; shipping artifacts retain the normal app entry. The tests use genuine source requests and native image decoding.

All required native acceptance gates have passed. Code review has no remaining Critical or Important findings. A minor test-fixture temporary-directory cleanup is deferred.

The final native receipts retain compiler `6cc123a`; later test and pipeline commits do not rebuild or relabel the SDK. Source availability remains dependent on each source's service and network. These checks establish the MangaDex journey and controlled HTTP image path, not every source in the catalogue.

## Publication state

The watcher pins source, shared host and compiler, validates overlay freshness, builds both SDK targets, updates one app lock and gates app promotion on both platforms. Failed downstream builds reuse the immutable SDK. The implementation was merged on 3 December 2026 IST. See the distribution follow-up for the current operational state.

Merge the [shared-host companion](https://github.com/Nyora-Manga/nyora-shared-datadriven/pull/1) into the watched `feat/desktop-parity` branch before integrating [the compiler/app PR](https://github.com/Hasan72341/Nyora/pull/1). Both PRs are now merged: shared host `997872d` and compiler/app `1eba1ea`.

The baseline artifacts below predate distribution signing. The follow-up provisions a genuine Android upload key and adds an installer-re-signed iOS sideload mode; see `nyora-mobile/README.md`. This baseline iOS device archive remains unsigned and is not a TestFlight release.

## Review artifacts

The local review bundle is `/Users/hasanraza/.codex/artifacts/nyora-mobile-2026-12-02/`. It contains `Nyora.apk` (release-mode preview, not store signing), `Nyora-device.zip` (unsigned iOS device app), paired SDK assets, checksummed receipts, raw native test evidence and Android/iOS screenshots. The original shipping APK SHA-256 is `6987da5223fdb669ea33d747632f3f79e24a30580b63b7030315c6642f12bc39`. The HTTP probe is present only in the separately compiled verification app.
