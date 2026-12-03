# Mobile web parity

The implementation uses native React Native screens, the shared Kotlin source engine, and SQLite. The reference is the web phone layout at `127deccc9c3421aaefd594e8a2c778cf05b0aebc`.

The final native app build, device checks, screenshot comparison and paired app publication are pending. GitHub rejected new private-repository jobs because of account billing/spending limits. The existing app in the local simulator is still the previous release.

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

Paths in the table are relative to `nyora-mobile/`. Parsing and source image requests remain native. Image tools receive downloaded pixels; native credentials are stored with SecureStore and omitted from backups. Local files and completed downloads stay on the device. The portable JSON format also supports web backups and the existing sync-table schema.

The app pipeline now publishes main-branch app changes after both signed native reading gates succeed. SDK lock/receipt-only commits are excluded from triggering another app build. Source/compiler changes continue through the immutable source → paired Kotlin SDK → Android/iOS app pipeline. Simulator tests select the runner's CPU while the SDK retains device, ARM simulator and Intel simulator slices.

## Evidence

- App data/service tests, TypeScript and compiler checks passed at `f03cd1c`: 49 app tests and 40 compiler tests (run `47151002535`). The additional legacy-source migration test was demonstrated failing and fixed at `d4332bf`; its verification attempt was rejected before startup by GitHub billing. Subsequent appearance, genre and viewport adjustments also await fresh app checks.
- The source-filter SDK passed Android plus 16 JVM and 6 iOS simulator tests in run `47143468352`. Both native SDK jobs and packaging succeeded; the outdated following app run was stopped. The immutable SDK was published from original artifact `15749296923`, manifest SHA-256 `96f5037bd44438aa2bbe779dd99765c83148c5d35ed9c03cc1c0d3305615c5ac`.
- Web bridge CI/build and Windows responsive checks passed at `80fc7c5` (run `47151891439`). Actual browser inference recognized the text test image, translated it to French, and colorized it. The browser used the actual models without source/helper image requests. The live deployed bridge also passed the actual source-page OCR, French translation and colorization checks with AbortSignal.any disabled. It rejected an untrusted origin, returned a matching request ID for validation errors, and made no source/helper image requests. Web PR2 merged at443b189 and deployment47158751938 passed on both nodes.
- Evidence files are in `~/.codex/artifacts/nyora-mobile-web-parity/`, including 15 live web phone screenshots, browser inference outputs, the SDK bundle and native SDK log.
