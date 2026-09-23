# Android data-driven source runtime, adaptive UI and crash fixes — 2026-09-20 to 2026-09-24

Branch `feature/data-driven-sources-2026-09-20` in `nyora-android`, built from the tree this
repository pinned (`b8ed619`). Spec:
[design](superpowers/specs/2026-09-20-android-data-driven-sources-and-adaptive-ui-design.md);
plan: [tasks 0–14](superpowers/plans/2026-09-20-android-data-driven-sources-and-adaptive-ui.md).
The original implementation was re-authored as `b24aadirohi` and merged through Android PR #6 into
`nyora-root`; PR #7 moved the data submodule to published `main`. The integration with Android
`main` and version 2.8.0 are described below. No release has been tagged or published.

## Lineage note (read first)

The tree this repository pins is the v2.1.6 base (`dc4a163`) plus the unified-backup and identity
work from August and September. The releases v2.6, v2.7.1 and v2.7.3 were built from
`nyora-android`'s remote `main`, which is the same v2.1.6 base plus 90 other commits: a JitPack
data-driven runtime with `DD_`-prefixed source names and engine-id manga ids, AniList discovery,
tracking sync, library sections and Play compliance. The local clone was shallow, which hid this.

This branch therefore ships its own data-driven runtime on the pinned tree and, in addition,
upgrades databases written by the shipped v2.6–v2.7.3 builds (schema 32 with `DD_` sources) and by
v2.1.6 (`JS_` sources) in one migration. The integration branch merges `nyora-root` into the
shipped `main` lineage, preserving its self-hosted sync, tracking, library sections and Play
permission changes together with the compiled engine, backup identities and adaptive layouts.

## What changed

### Source runtime (spec A)

- New Gradle module `:engine` compiles the `nyora-data-driven` checkout (`data/` submodule,
  49 engines, `EngineRegistry`, catalogue model) as an Android library against `android.jar`
  with core-library desugaring. The submodule is pinned at `b32237c` and tracks the data repository's `main`, carrying the September catalogue and
  engine repairs from the shared working tree, Hwago and EZmanga rows, and a regex named-group
  shim so the engines run on Android 6 and 7. The data branch was pushed and merged into the data repository's `main` (PR #1, `b32237c`) on
  2026-09-23; the submodule now tracks `main` and the temporary CI bootstrap bundle is removed.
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

The integration sets `versionName` to `2.8.0` and `versionCode` to `28000`. Signing, tagging and
publishing a release remain separate from this integration. The existing AniList client secret
in the mobile resources remains a pre-existing release follow-up.

## Known limits and follow-ups

- `THEBLANK` (dead) and the four sources that only the JavaScript bundle had are handled as: Hwago
  and EZmanga added to the catalogue, MangaNato.gg folded into `data:manganato`, TheBlank dropped.
- EZmanga sits behind Cloudflare Wall B; it is listed because Android has the WebView solver.
- `MIHON_` and numeric source rows are purged on upgrade, as the identity work in this lineage
  decided; a v2.7.3 user who relied on Mihon extensions loses those library rows.
- Deferred minors from every task review are recorded in the branch's ledger
  (`.superpowers/sdd/…/progress.md`, git-ignored) and in `final-review-findings.md` there.

## Integration into the shipped main lineage (2026-09-23)

The integration starts from Android `main` at `c6b84d2` and merges `nyora-root` at `02e6412`.
All 30 conflict files are resolved. Main's self-hosted account/sync protocol, tracking sync,
library sections, AniList discovery and Play permission removals coexist with the compiled
`:engine`, canonical identities, backup/sync barriers and adaptive layouts. The removed source
URL onboarding flow is not restored. Release ProGuard rules and the DomainVault startup order
are reconciled, and all build workflows initialize the published data submodule.

Version is **2.8.0 / 28000**. Final integration review additionally fixed two upgrade issues:
legacy parser-token preference files now follow the same canonical mapping as stored source
identities, and tracking pulls collapse aliases per tracker/manga before applying the newest
update or tombstone.

Fresh local verification includes 223 unit tests (zero failures/errors, one existing skip),
app/engine lint, debug and instrumentation APK assembly, and release R8 minification. All five
targeted database migration tests pass on Android 7. A saved database extracted from the shipped
v2.7.3 APK migrates from schema 32 to 34 on Android 7, preserving its two favourites and one
history row; the resulting source table has 839 canonical `data:` entries and no legacy entries.
The application opens the migrated library without a crash. The two pre-existing all-history
migration tests (`versions`, `migrateAll`) have incomplete assertions/schema fixtures and are
not included in those five targeted cases.

The rebuilt APK also passes the API 37 phone/tablet/fold-size smoke: MangaRead browse, Martial
Peak details with 3,864 chapters, chapter 1 page images and page advance. Tablet resizing preserves
the reader page, and tablet/half-open fold dimensions display two-pane details and chapters.
Physical hinge occlusion remains untested; ManhwaZ returned a network error and some remote
covers remained placeholders. No application crash was recorded during the checks.

The first PR CI run failed in SDK setup because the setup action defaults to the retired `tools`
package. All five Android workflows now explicitly request `platform-tools`; workflow syntax
validation passes.

Merged through [Android PR #8](https://github.com/Nyora-Manga/nyora-android/pull/8), opened by
`b24aadirohi` and merged by `Hasan72341`, into `main` at
`b4c8da2c86e13745d4257fc8e135d38fcfa51c6f` (2026-09-24 IST). The final
[GitHub debug-build check](https://github.com/Nyora-Manga/nyora-android/actions/runs/35902187683)
passed. The root repository pins that merge; no tag or public release was created.
