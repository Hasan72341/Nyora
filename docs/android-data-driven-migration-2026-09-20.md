# Android data-driven source runtime, adaptive UI and crash fixes — 2026-09-20 to 2026-09-22

Branch `feature/data-driven-sources-2026-09-20` in `nyora-android`, built from the tree this
repository pinned (`b8ed619`). Spec:
[design](superpowers/specs/2026-09-20-android-data-driven-sources-and-adaptive-ui-design.md);
plan: [tasks 0–14](superpowers/plans/2026-09-20-android-data-driven-sources-and-adaptive-ui.md).
Final head: ``61e7f55` (33 commits on top of `b8ed619`, one author, no attribution trailers)`. Nothing was pushed, tagged or released.

## Lineage note (read first)

The tree this repository pins is the v2.1.6 base (`dc4a163`) plus the unified-backup and identity
work from August and September. The releases v2.6, v2.7.1 and v2.7.3 were built from
`nyora-android`'s remote `main`, which is the same v2.1.6 base plus 90 other commits: a JitPack
data-driven runtime with `DD_`-prefixed source names and engine-id manga ids, MangaBaka discovery,
tracking sync, library sections and Play compliance. The local clone was shallow, which hid this.

This branch therefore ships its own data-driven runtime on the pinned tree and, in addition,
upgrades databases written by the shipped v2.6–v2.7.3 builds (schema 32 with `DD_` sources) and by
v2.1.6 (`JS_` sources) in one migration. The two continuations still need an integration decision:
rebase this branch onto `main`, cherry-pick `main`'s features onto this tree, or ship this tree as
the next release. That decision is the user's; the upgrade path is tested either way.

## What changed

### Source runtime (spec A)

- New Gradle module `:engine` compiles the `nyora-data-driven` checkout (`data/` submodule,
  49 engines, `EngineRegistry`, catalogue model) as an Android library against `android.jar`
  with core-library desugaring. The submodule is pinned to branch `android-sources-2026-09-20`
  (`f382276`), two commits ahead of the data repository's `main`: the September catalogue and
  engine repairs from the shared working tree, Hwago and EZmanga rows, and a regex named-group
  shim so the engines run on Android 6 and 7. The pin is unpublished; CI bootstraps the
  submodule from `.github/data-bootstrap/*.bundle` until it is pushed.
- `DataDrivenCatalogue` loads `nyora/catalogue.json` (1107 rows; 836 browsable after dropping
  broken, dead-patched and retired rows) and refreshes it daily through `CatalogueRefreshWorker`
  from the pinned data branch; a cache written against another bundled catalogue is discarded on
  app update.
- `DataDrivenMangaRepository` + `AndroidEngineContext` run every registry engine over the app's
  OkHttp client (Cloudflare interceptor, cookie jar, DoH, proxy). Native adapters ported from the
  shared engine: MangaFire (VRF signing), MangaNato family (JSON chapter API), ToonTop/ToonDex,
  MANGA Plus (protobuf, XOR image interceptor). `MadaraChapterFix` recovers chapter lists when
  `admin-ajax` fails.
- The 121-source QuickJS bundle, the JavaScript OTA worker and the `quickjs-kt` dependency are gone.
- Identity: persisted sources are `data:<catalogue-id lower-cased>`; local manga ids are the
  legacy 64-bit hash of parser token + url (what the JavaScript bundle, desktop, web and the sync
  backend use); chapter ids hash `" chapter " + url`; portable backup ids stay SHA-256 through
  the identity map. Migration 32→33 upgrades `JS_` and `DD_` sources and engine-id or
  `source|url` manga ids to that contract (alias merge with a collision guard and per-table recency
  rules); 33→34 renames nine spellings and folds `data:manganato-gg` into `data:manganato`.
  Cloud pulls canonicalise source refs and re-key remote ids the same way.

### Adaptive UI (spec B)

- `BaseActivity` no longer forces `fontScale = 1` and the stable device density, so the system
  display-size and font-size settings apply (the "UI is huge" report).
- `WindowSizeClasses` (compact / medium / expanded from `WindowMetricsCalculator`) drives the
  sheet-versus-dialog, timer FAB and settings-pane decisions; `values-w840dp` adds wider grids;
  the application is `resizeableActivity`.
- `FoldSupport` wraps `WindowInfoTracker`: in book posture the details screen splits info and
  chapters at the hinge and the reader keeps pages clear of it (one page per half in double-page
  mode); in tabletop posture the reader keeps the page above the hinge.

### Crash fixes (spec C)

- `FrameRateManager` called an API 35 method under an API 34 guard; the resulting
  `NoSuchMethodError` escaped `catch (Exception)` on every activity start on Android 14.
- `MangaTranslator` compared against `Bitmap.Config.HARDWARE` (API 26) on Android 6 and 7.
- `SupabaseConfig` built `EncryptedSharedPreferences` at process start; keystore failures now fall
  back after one keyset reset.
- A dangling `DownloadsActivity` manifest entry (lint `MissingClass`) was removed; the
  instrumentation runner class name was corrected.

## Verification

| Check | Result |
| --- | --- |
| `:app:testDebugUnitTest -PversionName=2.8.0` | 208 tests green at the final head (1 pre-existing skip) |
| `:engine:lintDebug`, `:app:lintDebug` | zero `NewApi` in Kotlin for both modules; 22 pre-existing app lint errors remain (18 `MissingQuantity`, 2 `UseRequireInsteadOfGet`, 1 `SupportAnnotationUsage`, 1 `@android:id/icon_frame` false positive) |
| Instrumented `MangaDatabaseTest` on API 24 | 32→33→34 cases green including a schema-32 database seeded with shipped-build shapes; `versions` and `migrateAll` fail as before the branch |
| Resizable emulator (API 37, arm64) | phone, foldable open, book and tabletop postures, tablet (navigation rail), desktop; density 560 + font scale 1.3 scales with the system; Madara browse/details/read; screenshots in the session scratchpad |
| Android 7.0 emulator (API 24, arm64) | launch, explore, source, read, translate; no `FATAL EXCEPTION` |
| Real v2.7.3 database | pulled from the shipped APK on a rooted emulator and transplanted into the debug build: `user_version` 34, 836 sources all `data:`, 2 favourites and history intact, migrated titles open and read |
| Final review | five area reviewers plus two adversarial verifiers per finding; five confirmed findings fixed in the final wave (see below) |

Not verifiable on this host: MangaNato search/details/read (the whole Nato family is Cloudflare-walled
from this network; the wall is detected and the WebView solver offered), the hinge gap geometry
(the AVD's hinge has zero width; the split at the fold line is measured), and tabletop with
double-page mode (never co-occurs on this AVD).

## Final fix wave

Five area reviewers found five confirmed Important findings; two adversarial verifiers checked
each. Fixed in `36d2ea4`…`53b621f` and the follow-up `9f92c0a`, `61e7f55`:

- The daily catalogue refresh fetched the data repository's `main`, which is behind the pinned
  submodule commit, and the refresh cache shadowed the bundled asset on every cold start. The
  worker now follows the branch named in `.gitmodules` (`BuildConfig.NYORA_CATALOGUE_REF`) and the
  cache is bound to the bundled catalogue's hash, so an app update always starts from its own asset.
- Engines that fetch pages by their own chapter id (MangAdventure, Iken API) received the legacy
  hash instead; the engine id now travels with the page request.
- Cloud pulls: bare `JS_`/`DD_` source refs pushed by v2.1.6 and v2.6–v2.7.3 are canonicalised,
  shipped chapter ids are re-keyed, pulled manga rows no longer wipe the locally cached chapter
  list, and source-preference rows collapse newest-first per source.
- The display-cutout inset mask introduced by the baseline insets commit could not be consumed
  below API 30 (a blank status-bar-high band under app bars on notched Android 9/10 phones); the
  mask is now API-aware.
- `app/schemas/…/32.json` is tracked so the instrumented migration tests run from a clean clone
  (re-run on Android 7: all five migration cases green).

Twenty-seven Minor findings are recorded in the branch's review artifacts for later triage.

## Before release

1. Push the data submodule branch: `git -C nyora-android/data push origin android-sources-2026-09-20`
   (and merge it to the data repository's `main`), then delete `.github/data-bootstrap` and the
   fallback in `.github/scripts/init-data-submodule.sh` as its header documents.
2. Decide the lineage integration (see the note above) and set `versionName`/`versionCode` above
   2.7.3 / 27300 in `app/build.gradle` so an upgrade installs over the shipped build.
3. Push `feature/data-driven-sources-2026-09-20` and open the pull request; CI needs the
   `submodules: recursive` checkout that the branch adds.

## Known limits and follow-ups

- `THEBLANK` (dead) and the four sources that only the JavaScript bundle had are handled as: Hwago
  and EZmanga added to the catalogue, MangaNato.gg folded into `data:manganato`, TheBlank dropped.
- EZmanga sits behind Cloudflare Wall B; it is listed because Android has the WebView solver.
- `MIHON_` and numeric source rows are purged on upgrade, as the identity work in this lineage
  decided; a v2.7.3 user who relied on Mihon extensions loses those library rows.
- Deferred minors from every task review are recorded in the branch's ledger
  (`.superpowers/sdd/…/progress.md`, git-ignored) and in `final-review-findings.md` there.
