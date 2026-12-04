# Mobile web parity

Nyora Mobile shares native React Native screens across Android and iOS, using the web phone layout as its reference. Both platforms execute source definitions through the shared Kotlin SDK and persist library, progress, bookmarks and downloads in SQLite.

Android starts with no online providers and requires a user-supplied catalogue JSON link in **Sources**. After activation, Sources opens to **All sources**, with separate All/Installed counts and an independent language filter; a fresh Android installation has no installed sources. iOS receives its catalogue through generated Kotlin resources at build time and opens the full eligible catalogue without link activation. The pinned catalogue has 1,108 definitions and 418 eligible nonadult sources; availability and content preferences determine the visible subset. Actual native flows browse GuyaCubari and read MangaDex. See [platform distribution](platform-source-distribution.md) for repository caching, refresh, removal and current verification.

## Implemented surfaces

| Surface | Native implementation |
| --- | --- |
| Header, drawer, five tabs and account onboarding | `App.tsx`, `src/welcome.tsx` |
| Real discovery rails, catalogue and native-source search | `src/discovery.tsx`, `src/discovery-service.ts`, `src/content.tsx` |
| Source catalogue, Android link activation, installation, pins, language and actual filters | `src/content.tsx`, `src/source-repository.tsx`, `src/engine.ts`, shared Kotlin `NativeBrowseFilters.kt` |
| Cover/list library, resume, categories, sorting, selection and statuses | `src/library.tsx`, `src/repository.ts`, `src/parity.ts` |
| Title metadata, chapter branches/read controls/downloads and tracking | `src/shelf.tsx`, `src/tracking.tsx` |
| History, bookmark notes, updates, statistics, downloads and local comics | `src/collections.tsx`, `src/downloads.ts`, `src/local-books.ts` |
| Reader modes, zoom, slider, chapter navigation, per-title settings and speech | `src/reader.tsx`, `src/zoom-page.tsx` |
| Appearance, reader, content, privacy, backup, cloud and tracking settings | `src/settings.tsx`, `src/account-service.ts`, `src/portable.ts` |
| Optional OCR, translation and colorization | `src/ai-page.tsx` and the web's dedicated image-only `mobile-ai.html` bridge |

Paths above are relative to `nyora-mobile/`. The shared native bridge supports actual source filter metadata and validated filter values. Account synchronization uses the existing authentication and table contracts; tracker connections use the existing OAuth relay. SecureStore holds credentials, which are omitted from backups. Downloaded chapters and imported comics stay on the device. Optional image tools receive downloaded pixels through the deployed image-only web bridge.

## Pipeline and provenance

Source or compiler updates produce one immutable paired SDK, verify its manifest and artifact checksums, install it atomically, inject native dependencies, and build both apps. Main app changes also trigger the signed release pipeline. Publication requires both native reading gates; lock/receipt-only commits do not trigger another build. Failed or partial SDKs cannot replace the working lock. The scheduled watcher reconciles source, host, compiler, SDK lock and app release receipt. Reconciliation run [47352280256](https://github.com/Hasan72341/Nyora/actions/runs/47352280256) returned `Mobile reconciliation: done` against the current source/host/compiler heads and published app receipt.

The current published SDK pins:

| Input | Commit |
| --- | --- |
| Source definitions | `a5640d5475897bc99d5797d51c410005aad7cf50` |
| Shared Kotlin host | `ce2c9de2e493590bd993f23c56d7f76fb3e3a3ec` |
| Compiler | `011c180836c03b8c63d388359debdef1d18678a9` |

Its original manifest SHA-256 is `13fc096a55ff84c11ad42629303fad211d93d6fdb9c28be9ca04260294a78c3b`. The app lock matches the original published SDK asset. SDK run [47324454446](https://github.com/Hasan72341/Nyora/actions/runs/47324454446) passed Android repository tests and packaging, 16 JVM tests, six real ARM iOS simulator tests, universal framework checks and publication of all four SDK assets. The framework contains device arm64 and both ARM/Intel simulator slices. Root PR7 and shared-host PR2 are merged; the canonical host branch preserves the exact pinned commit. Android contains a source-policy marker and no source JSON; iOS includes JSON generated into the framework at build time.

Android uses the persistent release/upload key. iOS uses an ad hoc signed device IPA that SideStore/AltStore or another sideloading installer must re-sign. The repository is public by the user's explicit instruction. Builds and suites run on GitHub; the final simulator app is staged headlessly, following the later request not to disturb the user's desktop.

## Verification

- Main [47345597324](https://github.com/Hasan72341/Nyora/actions/runs/47345597324) passed 50 mobile tests, TypeScript, 42 compiler tests, both native builds/network policies, complete reading gates, signing, verification and publication. App: `dd3b4216194ca38e59356268f03edbceea869d59`; common build: `96391465`.
- Android proves link activation, full catalogue, real GuyaCubari and MangaDex filters, decoded images, zoom/reset, bookmarks, downloads and restart with both radios disabled. Repository removal restores inactive Sources and preserves downloaded reading. iOS proves injected sources without a link field, the whole reading flow, persisted Page 1 and decoded downloaded images after restart. Image assertions require actual `Image.onLoad`.
- Additional [47348270486](https://github.com/Hasan72341/Nyora/actions/runs/47348270486) passed the exact signed APK at 320 dp and 393 dp. Earlier layout review used 15 web phone references.
- The [published release](https://github.com/Hasan72341/Nyora/releases/tag/mobile-app-dd3b4216194ca38e59356268f03edbceea869d59-13fc096a55ff84c11ad42629303fad211d93d6fdb9c28be9ca04260294a78c3b) has exactly five assets: APK, Play AAB, sideload IPA, SDK lock and `SHA256SUMS`. CI downloads all final assets before publication. Independent checks match all five public GitHub digests/sizes and release checksums against original run artifacts and the downloaded checksum file; the published lock is identical. All three binaries embed the original SDK manifest.
- APK v2/v3 and AAB signatures verify against persistent RSA4096 certificate `9654d1114b7caffa7e5b6b22bca2fda8f8c29d80a25766a09fd1fb72662250c0`. The arm64 IPA passes strict recursive ad hoc signature verification for installer re-signing; bundle/build match Android. No store submission occurred.
- The exact main ARM simulator archive is checksum-, commit-, SDK- and build-number-verified and staged without installation or foreground changes. The reader follow-up uses one 450 ms tap window; both native zoom/reset assertions pass. Detailed platform behavior and failure evidence are in [platform distribution](platform-source-distribution.md).
- The deployed web bridge passed real source-page OCR (112 characters), French translation (129 characters), colorization, cancellation fallback, origin rejection and matching error request IDs. It made no source/helper image requests. Web PR2 merged at `443b189e1cb07a10747e819520e0747b28663809`; deployment 47158751938 passed both nodes and verification.

Live OAuth consent and optional user-supplied provider credentials were not exercised without those credentials. Custom AI endpoint support remains subject to the deployed web content-security policy.

Current SDK, signed app, native smoke reports, publication checks and staged simulator evidence are in `~/.codex/artifacts/nyora-platform-source-distribution/`. Earlier web references and real model outputs remain in `~/.codex/artifacts/nyora-mobile-web-parity/`. No install or foreground change occurred after the headless directive.
