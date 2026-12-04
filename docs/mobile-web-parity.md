# Mobile web parity

The implementation uses native React Native screens, the shared Kotlin source engine, and SQLite. The reference is the web phone layout at `127deccc9c3421aaefd594e8a2c778cf05b0aebc`.

Both native app compilations passed at b5e6e16. Android reading, source filtering, zoom, bookmarks, downloads and disconnected restart passed at both320dp and393dp in run47285367391. The iOS reading gate and signed paired publication remain pending. The repository is public by explicit user instruction, which resolved the earlier Actions billing startup block. Work continues headlessly without changing the user’s open simulator after their request for silent work.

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

Sources opens to the full available catalogue, with separate All/Installed counts and a language filter independent of reading preferences. The native Android screenshots show418 eligible nonadult sources and12 installed. GuyaCubari browse returned6 real titles through the Kotlin SDK in addition to MangaDex. The legacy installed-only default caused upgraded apps to appear MangaDex-only.

Paths in the table are relative to `nyora-mobile/`. Parsing and source image requests remain native. Image tools receive downloaded pixels; native credentials are stored with SecureStore and omitted from backups. Local files and completed downloads stay on the device. The portable JSON format also supports web backups and the existing sync-table schema.

The app pipeline now publishes main-branch app changes after both signed native reading gates succeed. SDK lock/receipt-only commits are excluded from triggering another app build. Source/compiler changes continue through the immutable source → paired Kotlin SDK → Android/iOS app pipeline. Simulator tests select the runner's CPU while the SDK retains device, ARM simulator and Intel simulator slices.

## Evidence

- Current app data/service tests, TypeScript and compiler checks passed at2509daf (run47287421292):50 app tests and40 compiler tests. The legacy-source migration regression was demonstrated failing, fixed and verified.
- Both app native compilations and compiled network-policy checks passed atb5e6e16 in run47281923369. Its Android flow exposed a test query that needed clearing after navigating back; the corrected test ran against the original immutable artifacts, with app revision, checksum, SDK and compiled-input checks. Run47285367391 passed the full Android flow at320dp and393dp. The iOS counterpart encountered an XCTest screenshot-service timeout before a tap; app assertion failures are not retried. A targeted one-time driver restart preserves original failure artifacts and never retries app assertion failures. Run47287280256 completed the iOS guest journey through both sources, filters, decoded reading, zoom, bookmarking and download. Restart then exposed an accessibility defect: the bookmark visibly showedPage1, but the grouped iOS accessibility label omitted the page. The card label now includes page/total/source; the original assertion is retained for the final native gate. Full iOS offline verification remains pending.
- ARM simulator preview47282660678 passed and its originalb5e6e16 archive is checksum-verified and staged locally. It has not been installed into the user-facing simulator after the headless directive. The final paired SDK is published from compiler89bf05932d9126b4450b0bc3a410d4d5eaf34d48, sourcea5640d5475897bc99d5797d51c410005aad7cf50 and hostce2c9de2e493590bd993f23c56d7f76fb3e3a3ec. The app lock and installed vendor manifest match its original published lock. Main iOS builds retain their already-verified ARM simulator app as a CI artifact, so opening the exact build later requires no second compile.
- The current SDK native builds and packaging passed in run47296995620 (Android’s transient plugin-resolution failure was rerun; the successful ARM iOS artifact was retained). The immutable release has4 complete assets, original artifact15825795104, manifestSHA2566950c144b67a4d231a8ceef24814cb0adc308d19bb9db4d4658662fb185e18f8. The earlier compiler6481 SDK built successfully (16 JVM+6 simulator tests) but failed only its Intel-runner artifact upload and was never promoted. SDK workflows now use the available ARM runner; failed or partial SDKs are not published.
- Web bridge CI/build and Windows responsive checks passed at `80fc7c5` (run `47151891439`). Actual browser inference recognized the text test image, translated it to French, and colorized it. The browser used the actual models without source/helper image requests. The live deployed bridge also passed the actual source-page OCR, French translation and colorization checks with AbortSignal.any disabled. It rejected an untrusted origin, returned a matching request ID for validation errors, and made no source/helper image requests. Web PR2 merged at443b189 and deployment47158751938 passed on both nodes.
- Evidence files are in `~/.codex/artifacts/nyora-mobile-web-parity/`, including 15 live web phone screenshots, browser inference outputs, the SDK bundle and native SDK log.
