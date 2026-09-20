# Android: data-driven source runtime, adaptive UI, and API-level crash fixes

Date: 2026-09-20. Target tree: `nyora-android` as pinned by this repository (`b8ed619` plus the
uncommitted display-cutout and source-identity work). A new branch is created from that tree.

## Why this tree

`nyora-android` has two unrelated lineages. This repository pins the JavaScript-bundle lineage
(`dc4a163` → `b8ed619`), which carries the unified backup work and the 2026-09-17 identity fixes. The
remote `main` (`c6b84d2`, 2026-08-10) is an older Play-Store lineage with a data-driven bridge built
on the JitPack artifact `nyora-data-driven:v0.2.1`, and the sibling workspace
`Nyora-updated-2026-08-19/nyora-android` holds uncommitted native adapters on that lineage. This
design implements the runtime in the pinned tree and reuses the remote/sibling code as reference.

## Scope

1. Replace the 121-source QuickJS parser bundle with the data-driven engine and catalogue that web
   and the shared desktop engine already use, including the native adapters and interceptors added
   to `nyora-shared-datadriven` (MangaFire, MangaNato family, ToonTop/ToonDex, MANGA Plus, Madara
   chapter-list recovery, retired-identity guard, source patches).
2. Make the UI behave on tablets and foldables: respect system density and font scale, window
   size classes instead of a fixed tablet flag, hinge-aware reader and details layouts, expanded
   width resources, large-screen manifest hygiene.
3. Fix the crashes that occur on Android versions older than the developer's device, found by lint
   and code audit: an API 35 window call under an API 34 guard (every activity start on Android 14),
   an API 26 bitmap config on Android 6/7 in the translator, and unguarded encrypted-preferences
   creation at process start.

Non-goals: publishing releases, pushing to remotes, changing the `.nyorabk` archive contract,
merging the two Android lineages, Mihon extension support changes.

## A. Source runtime

### A1. Engine module

- New Gradle module `:engine` (`com.android.library`, `minSdk 23`, `compileSdk 36`, Kotlin, core
  library desugaring on). It compiles `data/engine/**` and `data/src/main/kotlin/**` from the
  data-driven checkout, excluding `app/nyora/data/runtime/**` (CLI harness and a JVM-only HTTP
  context). Dependencies: OkHttp (app BOM), jsoup 1.21.2, kotlinx-coroutines. `org.json` comes from
  the Android platform, so engine code is compiled against `android.jar` and lint's `NewApi` check
  applies to it.
- `data/` is a git submodule of `nyora-android` pointing at
  `https://github.com/nyora-manga/nyora-data-driven.git`. It is pinned to a commit that contains the
  current shared working-tree catalogue and engine fixes (the checkout under
  `nyora-shared-datadriven/data` at `2e552be` plus its uncommitted repairs). That commit is created
  in the submodule checkout only; it must be pushed to the data repository before CI or other
  machines can build. The engine build accepts `-Pnyora.dataDrivenDir=<path>` and falls back to
  `../nyora-shared-datadriven/data` when the submodule is absent, so local builds never block.
- `catalogue.json` and `blocked-sources.json` are bundled as assets `nyora/catalogue.json` and
  `nyora/blocked-sources.json` by a copy task. `SourcePatches.kt` stays the generated file it is.
- CI workflows check out submodules recursively.

### A2. Catalogue and source identity

- `DataDrivenMangaSource(catalogueId, engineKey, title, lang, nsfw, domain, contentType, config,
  pageSize, antiBot, cfWall)` implements `MangaSource` and `ContentSource`. `name` is the canonical
  portable identity `data:<catalogue-id lower-cased>`; this is what Room, preferences, sync and
  backups store. `catalogueId` keeps the row's original spelling for engine `SourceDef.id` and
  legacy hashing.
- `DataDrivenCatalogue` (singleton) parses the bundled asset with the same rules as the shared
  `DataDrivenCatalog`: reject malformed or duplicate ids, drop rows that are `broken`, listed in
  `SourcePatches.DEAD_SOURCES` (matched by `DD_<id>` or bare id, case-insensitive), or retired
  (`canonicalDataSourceId(id) != id`); apply `DOMAIN_OVERRIDES` and `TITLE_OVERRIDES`; keep rows whose
  engine the registry supports or that a native adapter serves. Android is a native client, so
  Wall-B Cloudflare rows are kept (the WebView solver handles them). A daily
  `CatalogueRefreshWorker` fetches the published catalogue, validates it with the same parser, and
  atomically replaces the in-memory snapshot and on-disk cache; any failure keeps the previous
  catalogue. This replaces the JavaScript OTA worker.
- Identity helpers (`core/parser/datadriven/StableMangaIdentity.kt`) are a port of the shared
  `LegacyMangaId.kt`: `legacyParserSourceName`, `canonicalLegacyMangaUrl`, `canonicalDataSourceId`,
  and `legacyMangaId(sourceName, url)`.
- Manga id contract: the local Room `manga_id` for a data source is
  `legacyMangaId(legacyParserSourceName(catalogueId), url).toString()`, the same signed 64-bit hash
  the JavaScript bundle stamped and the value desktop and web use on the sync wire. Chapter ids keep
  the bundle's convention `legacyMangaId(token, " chapter " + chapterUrl)` so existing history rows
  keep resolving. Portable backup ids remain `sha256(sourceId NUL contentKey)`; the backup identity
  map records portable → local for manga, which the data-model document already provides for.
- `Migration32To33` (unreleased; v2.7.3 shipped schema 32) stops re-keying manga rows to SHA-256. It
  keeps its table creation and the `JS_` → `data:` source canonicalization. A new `Migration33To34`
  renames the nine source spellings that differ from the catalogue (`data:bananascan-com` →
  `data:bananascan_com`, `hastateam-reader`, `cosmic-scans`, `komikdewasa-online`, `manga-scantrad`,
  `manhwa-es`, `mangafire-en`, `mangafire-ja`, and `data:asurascans-us` → `data:asurascans`) in
  `sources`, `manga.source` (bare or JSON-wrapped), and copies the per-source preference files.
  Manga ids do not change because the legacy hash does not embed the source string.
- The backup materializer assigns local manga ids through the identity map: an existing mapping
  wins, otherwise the legacy hash of (sourceId, contentKey). The projector already derives portable
  ids from local rows and is unchanged.
- `SupabaseSync` keeps pushing local ids. Pull normalizes each manga row like desktop: decode
  `source_ref`, recompute the legacy id from (source, url) when the source is a data source, and
  alias the remote id for dependent rows so canonical and alias rows collapse deterministically.

### A3. Repositories and routing

- `DataDrivenMangaRepository(source, catalogue entry, okHttp, SourceSettings)` is a port of the
  remote lineage's adapter plus the shared service's semantics: page = offset / pageSize; search
  when the filter has a query, tags, author, year, states or types; `UPDATED`/`NEWEST` → latest,
  otherwise popular; tags, states, content types and ratings mapped to engine filters; sort orders
  and capabilities read defensively; `getPageUrl` resolves through
  `engine.resolvePageImageRequest` and merges the source Referer, page headers and resolved headers.
- `AndroidEngineContext` is the remote lineage's context: the app's `@MangaHttpClient` (cookie jar,
  Cloudflare interceptor, DoH, proxy, common headers), requests tagged with the source, bounded
  response reads, no user agent override (the WebView UA owns `cf_clearance`).
- Native adapters ported from the shared engine and the sibling workspace: `MangaFireMangaRepository`
  (engine key `mangafire`), `NatoMangaRepository` (`data:manganato`, `manganelo`, `mangakakalot`,
  `mangakakalottv`, `mangabat`), `ToonDexMangaRepository` (`data:toonily_me`, `data:beehentai`),
  `MangaPlusMangaRepository` with `Protobuf.kt` for the `MANGAPLUSPARSER_*` rows, which the catalogue
  marks broken because the JSON API is gone. The routing table lives in `MangaRepository.Factory`.
- OkHttp interceptors added to the manga client: `MadaraChapterFix` (verbatim port) and
  `MangaPlusImageInterceptor`, which reads `X-Nyora-Mangaplus-Key` / `X-Nyora-Image-Key`, strips it,
  and XOR-decodes the image bytes.
- `MangaSourcesRepository.allMangaSources` becomes the catalogue's browsable sources.
  `CommonHeadersInterceptor`, `FaviconFetcher`, `RemoteListViewModel`, `core/model/MangaSource.kt`
  and tests move from the JavaScript source type to `DataDrivenMangaSource` via a `DomainAwareRepository`
  interface.
- The `js` package, `parsers.bundle.js`, `parsers_sources.json`, the QuickJS dependency, the OTA
  worker and its settings UI are removed.
- Four bundle sources have no catalogue row. `HWAGO` (`01.hwago.xyz`, alive, Madara) and `EZMANGA`
  (`ezmanga.org`, Iken engine, Cloudflare Wall B) are added to the data-driven catalogue in the same
  submodule commit. `MANGANATO_GG` is an alias domain of the `manganato` row, so its rows are merged
  into `data:manganato` with their manga ids re-keyed to that identity. `THEBLANK` does not resolve
  and is dropped; its rows resolve to an unknown source like any retired identity.

## B. Adaptive UI

- `BaseActivity.attachBaseContext` stops forcing `fontScale = 1` and `densityDpi =
  DENSITY_DEVICE_STABLE`. That override ignores the system display-size and font-size settings and is
  the cause of the "UI is huge" report on the Oppo Find X9 Ultra.
- `core/ui/util/WindowSizeClasses.kt` computes width and height classes (compact < 600dp, medium <
  840dp, expanded) from `WindowMetricsCalculator`, and a `windowSizeClass` extension on `Activity`
  and `Fragment`. Code that reads `R.bool.is_tablet` for layout decisions switches to it where the
  decision depends on the current window rather than the inflated resources; the bool stays for
  resource selection. `values-w840dp` adds `explore_buttons_columns=6` and
  `preferred_grid_width=160dp`.
- Foldables: `FoldSupport` wraps `WindowInfoTracker` and exposes the current `FoldingFeature`. The
  reader, in tabletop posture (horizontal hinge, half-opened), keeps the page above the hinge and the
  controls below it; in book posture (vertical hinge, half-opened, separating) it aligns double-page
  mode's gutter with the hinge and pads single pages away from it. Details, when expanded and
  separating, splits info and chapters at the hinge. Layout uses `FoldingFeature.bounds` translated
  into the activity's window coordinates.
- Manifest: the application declares `android:resizeableActivity="true"`; no activity locks
  orientation in the manifest (the reader keeps its user setting); size-change handling stays as
  today (recreate for most activities, `configChanges` for browser and reader).
- Verification on the installed `Resizable_Experimental` emulator (phone, foldable open and half
  opened, tablet) with screenshots of home, explore, details and reader.

## C. Crash fixes

- `FrameRateManager.boostApi34` calls `Window.setFrameRateBoostOnTouchEnabled`, an API 35 method,
  under an API 34 guard; the resulting `NoSuchMethodError` is an `Error` and escapes the
  `catch (Exception)`. Every activity calls it in `onCreate`, so Android 14 crashes on launch. The
  guard moves to `VANILLA_ICE_CREAM`.
- `MangaTranslator.preprocessBitmapForOcr` compares against `Bitmap.Config.HARDWARE`, an API 26
  field, without a guard; Android 6 and 7 throw `NoSuchFieldError` when translating a page.
- `SupabaseConfig` builds `EncryptedSharedPreferences` in a singleton that the application injects at
  process start. Keystore failures on older devices (`KeyStoreException`, `AEADBadTagException`,
  corrupt keysets) become launch crashes; creation is wrapped, the keyset is reset once on failure,
  and a plain preferences fallback is used if it fails again.
- `TranslationOverlayView` passes a wrong constant to `breakStrategy` (lint `WrongConstant`).
- Lint `NewApi` becomes part of verification for both modules; a lint baseline is not introduced.

## Verification

- `./gradlew :engine:assembleDebug :engine:lintDebug :app:assembleDebug :app:lintDebug` with zero
  `NewApi` errors, `./gradlew :app:testDebugUnitTest` green including new tests for identity,
  catalogue parsing, migrations 32→33 and 33→34, page-request headers, and the sync pull alias.
- Live smoke through the built app on the resizable emulator: browse two data-driven sources, one
  native adapter (MangaNato), open details, read a chapter; then the same install on an API 23 or
  24 emulator image for launch, browse and translate.
- Adversarial review of the full diff before the final commits.

## Git

Commits are authored by the configured identity (`hasan72341`); pushes use the active GitHub login
(`b24aadirohi`, a collaborator on `Hasan72341/nyora-android`) only if the user asks. No AI attribution
anywhere. Pre-existing uncommitted work is committed first in its own commits so the new work is
reviewable on its own.
