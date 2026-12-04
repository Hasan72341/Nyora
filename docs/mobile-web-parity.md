# Mobile web parity

Nyora Mobile shares native React Native screens across Android and iOS, using the web phone layout as its reference. Both platforms execute the same source definitions through the Kotlin SDK and persist library, progress, bookmarks and downloads in SQLite.

Sources now opens to **All sources**, with separate All/Installed counts and an independent language filter. The previous installed-only default made upgraded apps with only MangaDex installed appear to support one source. Actual Android and iOS screenshots show 418 eligible nonadult sources and 12 installed; GuyaCubari returned six genuine titles through the native engine, alongside working MangaDex reading. The bundled definition catalogue has 1,108 entries; availability and content preferences determine the visible subset.

## Implemented surfaces

| Surface | Native implementation |
| --- | --- |
| Header, drawer, five tabs and account onboarding | `App.tsx`, `src/welcome.tsx` |
| Real discovery rails, catalogue and native-source search | `src/discovery.tsx`, `src/discovery-service.ts`, `src/content.tsx` |
| Source catalogue, installation, pins, language and actual filters | `src/content.tsx`, `src/engine.ts`, shared Kotlin `NativeBrowseFilters.kt` |
| Cover/list library, resume, categories, sorting, selection and statuses | `src/library.tsx`, `src/repository.ts`, `src/parity.ts` |
| Title metadata, chapter branches/read controls/downloads and tracking | `src/shelf.tsx`, `src/tracking.tsx` |
| History, bookmark notes, updates, statistics, downloads and local comics | `src/collections.tsx`, `src/downloads.ts`, `src/local-books.ts` |
| Reader modes, zoom, slider, chapter navigation, per-title settings and speech | `src/reader.tsx`, `src/zoom-page.tsx` |
| Appearance, reader, content, privacy, backup, cloud and tracking settings | `src/settings.tsx`, `src/account-service.ts`, `src/portable.ts` |
| Optional OCR, translation and colorization | `src/ai-page.tsx` and the web's dedicated image-only `mobile-ai.html` bridge |

Paths above are relative to `nyora-mobile/`. The shared native bridge supports actual source filter metadata and validated filter values. Account synchronization uses the existing authentication and table contracts; tracker connections use the existing OAuth relay. SecureStore holds credentials, which are omitted from backups. Downloaded chapters and imported comics stay on the device. Optional image tools receive downloaded pixels through the deployed image-only web bridge.

## Pipeline and provenance

Source or compiler updates produce one immutable paired SDK, verify its manifest and artifact checksums, install it atomically, inject native dependencies, and build both apps. Main app changes also trigger the signed release pipeline. Publication requires both native reading gates; lock/receipt-only commits do not trigger another build. Failed or partial SDKs cannot replace the working lock. The scheduled watcher reconciles source, host, compiler, SDK lock and app release receipt. Reconciliation run [47318178269](https://github.com/Hasan72341/Nyora/actions/runs/47318178269) returned `Mobile reconciliation: done` against the current source/host/compiler heads and published app receipt.

The current published SDK pins:

| Input | Commit |
| --- | --- |
| Source definitions | `a5640d5475897bc99d5797d51c410005aad7cf50` |
| Shared Kotlin host | `ce2c9de2e493590bd993f23c56d7f76fb3e3a3ec` |
| Compiler | `89bf05932d9126b4450b0bc3a410d4d5eaf34d48` |

Its original manifest SHA-256 is `6950c144b67a4d231a8ceef24814cb0adc308d19bb9db4d4658662fb185e18f8`. The app lock matches the original published SDK asset. SDK run [47296995620](https://github.com/Hasan72341/Nyora/actions/runs/47296995620) passed Android packaging, 16 JVM tests, six real ARM iOS simulator tests, universal framework checks and publication of all four SDK assets. The framework contains device arm64 and both ARM/Intel simulator slices. Root PR6 and shared-host PR2 are merged; the canonical host branch preserves the exact pinned commit.

Android uses the persistent release/upload key. iOS uses an ad hoc signed device IPA that SideStore/AltStore or another sideloading installer must re-sign. The repository is public by the user's explicit instruction. Builds and suites run on GitHub; the final simulator app is staged headlessly, following the later request not to disturb the user's desktop.

## Verification

- Main run [47311322321](https://github.com/Hasan72341/Nyora/actions/runs/47311322321) passed all required jobs: 50 mobile tests, TypeScript, 40 compiler tests, both native builds, compiled network policies, both reading gates, verification and publication. App commit: `722ee2e4109acb816a8d5aa341c67fe25fcfac87`; matching Android/iOS build number: `96378247`.
- Both native journeys exercised guest onboarding, discovery, the full source catalogue, real GuyaCubari browse, MangaDex filter application, actual decoded pages, zoom/reset, bookmarks, downloads and process restart. Android disabled both radios before reopening the downloaded chapter. iOS confirmed the persisted Page 1 label, decoded downloaded image and bookmark after restart. The image assertion depends on actual `Image.onLoad`. The bookmark accessibility fix retains the original Page 1 assertion.
- Additional Android review [47285367391](https://github.com/Hasan72341/Nyora/actions/runs/47285367391) passed the complete journey at both 320 dp and 393 dp. Live phone screenshots were compared with 15 web references.
- The [published release](https://github.com/Hasan72341/Nyora/releases/tag/mobile-app-722ee2e4109acb816a8d5aa341c67fe25fcfac87-6950c144b67a4d231a8ceef24814cb0adc308d19bb9db4d4658662fb185e18f8) contains exactly five verified assets: `Nyora.apk`, `Nyora.aab`, `Nyora.ipa`, `engine-sdk.lock.json` and `SHA256SUMS`. All were downloaded again and matched their original run artifacts, published receipt and checksums. All three binary artifacts embed the same original SDK manifest. The release APK matches the exact signed APK exercised by the Android smoke gate.
- APK v2/v3 and AAB signatures verify against the persistent 4096-bit upload key, certificate SHA-256 `9654d1114b7caffa7e5b6b22bca2fda8f8c29d80a25766a09fd1fb72662250c0`. The device IPA passes strict recursive signature verification, is arm64, and has an ad hoc signature for installer re-signing. Its bundle ID and build number match the Android receipt. No store submission was performed.
- The exact main-run ARM simulator archive is checksum-, app-commit-, SDK- and build-number-verified and staged locally. Simulator compilation precedes boot to avoid overlapping compiler/simulator memory use. The user's desktop and open simulator were left undisturbed.
- The deployed web bridge passed real source-page OCR (112 characters), French translation (129 characters), colorization, cancellation fallback, origin rejection and matching error request IDs. It made no source/helper image requests. Web PR2 merged at `443b189e1cb07a10747e819520e0747b28663809`; deployment 47158751938 passed both nodes and verification.

Live OAuth consent and optional user-supplied provider credentials were not exercised without those credentials. Custom AI endpoint support remains subject to the deployed web content-security policy.

Local evidence is retained in `~/.codex/artifacts/nyora-mobile-web-parity/`: 15 web phone references, native phone screenshots and smoke reports, actual model outputs, original SDK assets and the verification ledger. The final simulator app is staged for later use; no install or foreground change was performed after the headless directive.
