# Android data-driven sources, adaptive UI and crash fixes — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Android JavaScript parser bundle with the shared data-driven engine and its native adapters, make the UI adaptive for tablets and foldables, and fix the API-level crashes on older Android versions.

**Architecture:** A new `:engine` Android library compiles the `nyora-data-driven` submodule's generic engines against `android.jar`. The app adapts one catalogue row to the existing `MangaRepository` contract through `DataDrivenMangaRepository` (generic engines) or one of four native repositories, keeps the legacy 64-bit manga id contract, and stores sources under the canonical `data:<id>` identity. UI work is resource- and window-size-class driven with a small fold helper around `androidx.window`.

**Tech Stack:** Kotlin 2.2, AGP 9 (Groovy DSL in `app/build.gradle`, Kotlin DSL allowed for the new module), Hilt, Room 2.7, OkHttp 5.2, jsoup 1.21, kotlinx-serialization, androidx.window 1.4, JUnit 4 unit tests, Android Lint.

**Spec:** `docs/superpowers/specs/2026-09-20-android-data-driven-sources-and-adaptive-ui-design.md` (root `Nyora` repository)

## Global Constraints

- Work in `/Users/hasanraza/Desktop/kotatsu/Nyora/nyora-android` on branch `feature/data-driven-sources-2026-09-20`. Never touch the sibling workspace `Nyora-updated-2026-08-19` except to read it.
- Git author is the configured identity (`hasan72341`). No `Co-Authored-By`, no "Generated with" lines, no AI mention in commits, code, comments, docs or resources.
- Do not push, tag, release or repin other submodules. Do not commit `local.properties`, keystores or `.env.sync`.
- `minSdk 23`, `compileSdk 36`, `targetSdk 36`. Lint `NewApi` must report zero errors in `:app` and `:engine` at the end of every task that touches Kotlin.
- Persisted source identity is always `data:<catalogue-id lower-cased>` matching `Regex("data:[a-z0-9][a-z0-9._-]*")`. Runtime code never writes `JS_`, `DD_`, `parser:` or `script:` identities.
- Local manga id for a data source is `legacyMangaId(legacyParserSourceName(catalogueId), canonicalLegacyMangaUrl(...)).toString()`; chapter id is `legacyMangaId(legacyParserSourceName(catalogueId), " chapter " + chapterUrl).toString()`. Portable backup ids stay SHA-256.
- Only one Gradle build at a time on this machine (24 GB RAM, 8 GB daemon heap). Use `--console=plain -q` and redirect logs to the scratchpad.
- Reference code (read-only): remote lineage `git show origin/main:<path>` inside `nyora-android`, sibling workspace `/Users/hasanraza/Desktop/kotatsu/Nyora-updated-2026-08-19/nyora-android`, shared engine `/Users/hasanraza/Desktop/kotatsu/Nyora/nyora-shared-datadriven/src/jvmMain/kotlin/com/nyora/hasan72341/shared/extension/`, data checkout `/Users/hasanraza/Desktop/kotatsu/Nyora/nyora-shared-datadriven/data`.

Build and test commands (run from `nyora-android`):

```bash
./gradlew :app:compileDebugKotlin -q --console=plain
./gradlew :app:testDebugUnitTest --tests "<class>" -q --console=plain
./gradlew :app:lintDebug -q --console=plain          # exits 1 while pre-existing lint errors remain; read app/build/reports/lint-results-debug.xml and count NewApi
./gradlew :engine:assembleDebug :engine:lintDebug -q --console=plain
./gradlew :app:assembleDebug -q --console=plain
```

Lint error triage: `python3 - <<'PY'` … parse `app/build/reports/lint-results-debug.xml`, print issues with `id == "NewApi"`. The 18 pre-existing `MissingQuantity`, `UseRequireInsteadOfGet`, `SupportAnnotationUsage` and `MissingClass` errors are out of scope unless a task says otherwise.

---

### Task 0: Branch and baseline commits

**Files:**
- Modify: nothing new; commits the existing working tree.

**Interfaces:**
- Produces: branch `feature/data-driven-sources-2026-09-20` with the pre-existing work committed in two commits.

- [ ] **Step 1: Create the branch from the detached HEAD**

```bash
cd /Users/hasanraza/Desktop/kotatsu/Nyora/nyora-android
git switch -c feature/data-driven-sources-2026-09-20
```

- [ ] **Step 2: Confirm the tree compiles before any change**

Run: `./gradlew :app:compileDebugKotlin -q --console=plain > /tmp/baseline-compile.log 2>&1; echo $?`
Expected: `0`.

- [ ] **Step 3: Commit the display-cutout inset work**

Everything in `git status` except the identity files listed in Step 4 is inset work (`contentInsetsType` replacing `systemBars()` in 55 files plus `item_empty_state.xml`).

```bash
git add -A
git reset -q -- app/src/main/kotlin/com/nyora/hasan72341/backups/data/NyoraSourceIdentity.kt \
  app/src/main/kotlin/com/nyora/hasan72341/core/SourcePatches.kt \
  app/src/main/kotlin/com/nyora/hasan72341/core/db/migrations/Migration32To33.kt \
  app/src/main/kotlin/com/nyora/hasan72341/sync/supabase/SupabaseSync.kt \
  app/src/main/kotlin/com/nyora/hasan72341/sync/supabase/SupabaseMangaPayload.kt \
  app/src/test/kotlin/com/nyora/hasan72341/backups/data/NyoraSourceIdentityMappingTest.kt \
  app/src/test/kotlin/com/nyora/hasan72341/backups/data/NyoraCanonicalSourceIdentityTest.kt \
  app/src/test/kotlin/com/nyora/hasan72341/sync/supabase/SupabaseMangaPayloadTest.kt
git commit -q -m "fix(ui): inset content by system bars and display cutout"
```

- [ ] **Step 4: Commit the source-identity work**

```bash
git add -A
git commit -q -m "fix(sources): require canonical data: identities and regenerate source patches"
git status --short   # must be empty
```

---

### Task 1: Crash fixes for older Android versions

**Files:**
- Modify: `app/src/main/kotlin/com/nyora/hasan72341/core/ui/util/FrameRateManager.kt:21-24,58-66`
- Modify: `app/src/main/kotlin/com/nyora/hasan72341/ai/MangaTranslator.kt:600-606`
- Modify: `app/src/main/kotlin/com/nyora/hasan72341/ai/TranslationOverlayView.kt:231-237`
- Modify: `app/src/main/kotlin/com/nyora/hasan72341/sync/supabase/SupabaseConfig.kt:20-30`
- Create: `app/src/main/kotlin/com/nyora/hasan72341/core/prefs/SecurePreferences.kt`

**Interfaces:**
- Produces: `object SecurePreferences { fun open(context: Context, name: String): SharedPreferences }`.

- [ ] **Step 1: Gate the frame-rate boost on API 35**

`Window.setFrameRateBoostOnTouchEnabled` exists from API 35. Replace the second guard and annotation:

```kotlin
if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
    boostApi35(window)
}
...
@RequiresApi(Build.VERSION_CODES.VANILLA_ICE_CREAM)
private fun boostApi35(window: Window) {
    try {
        window.setFrameRateBoostOnTouchEnabled(true)
    } catch (_: Throwable) {
        // OEM builds may reject the request; never fail activity creation over a hint.
    }
}
```

- [ ] **Step 2: Guard the hardware bitmap check**

```kotlin
val softwareBitmap = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && original.config == Bitmap.Config.HARDWARE) {
    original.copy(Bitmap.Config.ARGB_8888, false) ?: original
} else {
    original
}
```

Add `import android.os.Build` if missing.

- [ ] **Step 3: Use the right break-strategy constant**

`StaticLayout.Builder.setBreakStrategy` takes `LineBreaker.BREAK_STRATEGY_*` on API 29+ and the equal-valued `Layout.BREAK_STRATEGY_*` earlier; lint wants the `LineBreaker` constant guarded. Replace the line with:

```kotlin
.setBreakStrategy(
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) android.graphics.text.LineBreaker.BREAK_STRATEGY_SIMPLE
    else Layout.BREAK_STRATEGY_SIMPLE,
)
```

- [ ] **Step 4: Create the resilient encrypted preferences factory**

```kotlin
package com.nyora.hasan72341.core.prefs

import android.content.Context
import android.content.SharedPreferences
import android.util.Log
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import java.io.File

/**
 * Encrypted preferences that never take the process down. Keystore failures are common on
 * older devices (corrupt keysets after a restore, OEM keystore bugs); one reset is attempted,
 * after which a plain preferences file with the same name is used.
 */
object SecurePreferences {

    fun open(context: Context, name: String): SharedPreferences {
        encrypted(context, name)?.let { return it }
        deleteKeyset(context, name)
        encrypted(context, name)?.let { return it }
        Log.w(TAG, "Encrypted preferences unavailable, using plain preferences for $name")
        return context.getSharedPreferences("${name}_plain", Context.MODE_PRIVATE)
    }

    private fun encrypted(context: Context, name: String): SharedPreferences? = try {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            context,
            name,
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
        )
    } catch (e: Throwable) {
        Log.e(TAG, "Cannot open encrypted preferences $name", e)
        null
    }

    private fun deleteKeyset(context: Context, name: String) {
        runCatching {
            context.getSharedPreferences(name, Context.MODE_PRIVATE).edit().clear().commit()
            File(context.applicationInfo.dataDir, "shared_prefs/$name.xml").delete()
        }
    }

    private const val TAG = "SecurePreferences"
}
```

Then in `SupabaseConfig` delete the `masterKey` property and replace the `prefs` initializer with `private val prefs: SharedPreferences = SecurePreferences.open(context, "supabase_secure_prefs")`.

- [ ] **Step 5: Compile and lint**

Run: `./gradlew :app:compileDebugKotlin -q --console=plain && ./gradlew :app:lintDebug -q --console=plain; python3 -c "import xml.etree.ElementTree as E;t=E.parse('app/build/reports/lint-results-debug.xml').getroot();print([ (i.get('message')[:80]) for i in t.findall('issue') if i.get('id') in ('NewApi','WrongConstant')])"`
Expected: the list contains only the `@android:id/icon_frame` layout entry (a false positive for AndroidX Preference) — no Kotlin `NewApi` and no `WrongConstant` entries.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -q -m "fix: guard API 35 frame-rate boost, API 26 hardware bitmaps, and keystore-backed preferences"
```

---

### Task 2: `data` submodule and the `:engine` module

**Files:**
- Create: `.gitmodules`, `data/` (submodule), `engine/build.gradle.kts`, `engine/src/main/AndroidManifest.xml`, `engine/consumer-rules.pro`
- Modify: `settings.gradle` (add `include ':engine'`), `gradle/libs.versions.toml` (add `jsoup = "1.21.2"` and `jsoup = { module = "org.jsoup:jsoup", version.ref = "jsoup" }`), `.github/workflows/debug.yml`, `nightly.yml`, `release.yml` (add `with: submodules: recursive` to every `actions/checkout@v4`), `README.md` (build section: `git submodule update --init --recursive`).
- Modify in the submodule: `data/repo/madara.json` (add HWAGO), `data/repo/iken.json` (add EZMANGA), regenerate `data/catalogue.json` and `data/blocked-sources.json`.

**Interfaces:**
- Produces: Gradle project `:engine` exposing packages `app.nyora.data.engine` (`EngineRegistry`, `SourceEngine`, `SourceDef`, `EngineConfig`, `EngineId`, `ContentType`, `EngineContext`, `HttpRequest`, `HttpResponse`, `HtmlDocument`, `DomNode`, `SourcePrefs`, `AntiBotKind`, `ImageRequest`, `UnsupportedImageRequestException`) and `app.nyora.core.model` (`Manga`, `MangaChapter`, `MangaPage`, `MangaTag`, `MangaListFilter`, `SortOrder`, `MangaState`, `ContentRating`). Assets `nyora/catalogue.json`, `nyora/blocked-sources.json`.

- [ ] **Step 1: Add the submodule from the local checkout, then repoint its URL**

```bash
cd /Users/hasanraza/Desktop/kotatsu/Nyora/nyora-android
git -c protocol.file.allow=always submodule add /Users/hasanraza/Desktop/kotatsu/Nyora/nyora-shared-datadriven/data data
git config -f .gitmodules submodule.data.url https://github.com/nyora-manga/nyora-data-driven.git
git submodule sync -q
cd data && git remote set-url origin https://github.com/nyora-manga/nyora-data-driven.git && git checkout -q -B android-sources-2026-09-20 2e552be
```

- [ ] **Step 2: Copy the shared working-tree repairs into the submodule**

```bash
rsync -a --exclude .git --exclude build --exclude .gradle --exclude .kotlin \
  /Users/hasanraza/Desktop/kotatsu/Nyora/nyora-shared-datadriven/data/ /Users/hasanraza/Desktop/kotatsu/Nyora/nyora-android/data/
cd /Users/hasanraza/Desktop/kotatsu/Nyora/nyora-android/data && git status --short | wc -l   # ≈ 39 changed files
```

- [ ] **Step 3: Add the two sources that only the JavaScript bundle had**

Append to the array in `repo/madara.json`:

```json
{
  "id": "HWAGO",
  "name": "Hwago",
  "lang": "ko",
  "nsfw": true,
  "contentType": "HENTAI",
  "engine": "madara",
  "domain": "01.hwago.xyz",
  "config": {},
  "needsCustomLogic": false,
  "pageSize": 12,
  "broken": false
}
```

Use the language and nsfw values from `app/src/main/assets/parsers_sources.json` (entries `HWAGO` and `EZMANGA`) rather than the ones above if they differ. Append to `repo/iken.json`:

```json
{
  "id": "EZMANGA",
  "name": "EZmanga",
  "lang": "en",
  "nsfw": false,
  "contentType": "MANGA",
  "engine": "iken",
  "domain": "ezmanga.org",
  "config": {},
  "needsCustomLogic": false,
  "pageSize": 18,
  "antiBot": "cloudflare",
  "cfWall": "B",
  "broken": false
}
```

Then regenerate: `python3 tools/build-catalogue.py` (read the script's header first; if it needs `requirements-dev.txt`, `pip3 install -r requirements-dev.txt --user`). Verify: `python3 -c "import json;c=json.load(open('catalogue.json'))['sources'];print([r['id'] for r in c if r['id'] in ('HWAGO','EZMANGA')], len(c))"` → both ids present, count 1107. `THEBLANK` (dead) and `MANGANATO_GG` (an alias domain of the `manganato` row) are intentionally not added.

- [ ] **Step 4: Commit inside the submodule and record the pin**

```bash
cd /Users/hasanraza/Desktop/kotatsu/Nyora/nyora-android/data
git add -A && git commit -q -m "sources: ship the September source repairs and add Hwago and EZmanga rows"
cd .. && git add .gitmodules data && git status --short
```

Note for the final report: this data commit exists only locally and must be pushed to `nyora-manga/nyora-data-driven` before CI can initialize the submodule.

- [ ] **Step 5: Create the engine module**

`settings.gradle`: add `include ':engine'` before `include ':translator'`.

`engine/build.gradle.kts`:

```kotlin
import java.io.File

plugins {
    id("com.android.library")
    id("kotlin-android")
}

// The data-driven checkout: the submodule when initialized, else the sibling shared checkout,
// else an explicit -Pnyora.dataDrivenDir=<path>.
val dataDrivenDir: File = listOfNotNull(
    (findProperty("nyora.dataDrivenDir") as String?)?.let(::File),
    rootProject.file("data"),
    rootProject.file("../nyora-shared-datadriven/data"),
).firstOrNull { File(it, "engine/EngineRegistry.kt").isFile }
    ?: error("nyora-data-driven checkout not found: run `git submodule update --init` or pass -Pnyora.dataDrivenDir")

val engineSources = layout.buildDirectory.dir("generated/engine-src")
val engineAssets = layout.buildDirectory.dir("generated/engine-assets")

val syncEngineSources by tasks.registering(Sync::class) {
    from(File(dataDrivenDir, "engine")) { into("engine") }
    from(File(dataDrivenDir, "src/main/kotlin")) {
        into("src")
        exclude("app/nyora/data/runtime/**")   // CLI harness and JVM-only HTTP context
    }
    into(engineSources)
}

val syncEngineAssets by tasks.registering(Sync::class) {
    from(File(dataDrivenDir, "catalogue.json"), File(dataDrivenDir, "blocked-sources.json"))
    into(engineAssets.map { it.dir("nyora") })
}

android {
    namespace = "com.nyora.hasan72341.engine"
    compileSdk = 36
    defaultConfig { minSdk = 23 }
    buildTypes {
        create("nightly") { initWith(getByName("release")) }
    }
    compileOptions {
        isCoreLibraryDesugaringEnabled = true
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    sourceSets["main"].kotlin.srcDir(engineSources)
    sourceSets["main"].assets.srcDir(engineAssets)
    lint {
        abortOnError = true
        // Engine sources are vendored; only API-level and correctness classes matter here.
        disable += setOf("UnusedResources", "GradleDependency", "NewerVersionAvailable", "OldTargetApi", "DefaultLocale", "SimpleDateFormat", "Aligned16KB")
    }
}

tasks.matching { it.name.startsWith("compile") || it.name.contains("Lint") || it.name.contains("Assets") }.configureEach {
    dependsOn(syncEngineSources, syncEngineAssets)
}

dependencies {
    coreLibraryDesugaring(libs.desugar.jdk.libs)
    api(platform(libs.okhttp.bom))
    api(libs.okhttp)
    api(libs.jsoup)
    api(libs.kotlinx.coroutines.android)
}
```

`engine/src/main/AndroidManifest.xml`: `<manifest xmlns:android="http://schemas.android.com/apk/res/android" />`.

If AGP rejects `kotlinOptions`, use `kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }` in the module (the app uses `kotlinOptions`, so match whichever compiles). The app's `nightly` build type needs a matching build type in the library, hence the `create("nightly")`.

- [ ] **Step 6: Build and lint the engine**

Run: `./gradlew :engine:assembleDebug -q --console=plain > /tmp/engine-build.log 2>&1; echo $?`
Expected: `0`. Fix compile errors caused by Android's `org.json` (methods that exist in the JVM jar but not in `android.jar`) by adding small private extension helpers in a new file `engine/src/main/kotlin/app/nyora/data/engine/AndroidJsonCompat.kt` only if needed; do not edit files under `data/`.

Run: `./gradlew :engine:lintDebug -q --console=plain; python3 -c "import xml.etree.ElementTree as E;t=E.parse('engine/build/reports/lint-results-debug.xml').getroot();print([(i.get('message')[:100], i.find('location').get('file').split('/')[-1], i.find('location').get('line')) for i in t.findall('issue') if i.get('id')=='NewApi'])"`
Expected: `[]`. If a `NewApi` error points into `data/engine`, report it in the task summary with the exact API; the fix belongs in the data repository and is applied there (in the submodule, as a second commit) using a `Build.VERSION.SDK_INT` guard or a Kotlin stdlib equivalent.

- [ ] **Step 7: Wire the app dependency and CI, then compile the app**

`app/build.gradle` dependencies: add `implementation project(':engine')` next to `implementation project(':translator')`. Workflows: add `submodules: recursive` under each `actions/checkout@v4` `with:` block. README: add the submodule init line to "Build from Source".

Run: `./gradlew :app:compileDebugKotlin -q --console=plain; echo $?` → `0`.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -q -m "build: compile the data-driven engine as an Android library from the nyora-data-driven submodule"
```

---

### Task 3: Stable manga identity helpers

**Files:**
- Create: `app/src/main/kotlin/com/nyora/hasan72341/core/parser/datadriven/StableMangaIdentity.kt`
- Test: `app/src/test/kotlin/com/nyora/hasan72341/core/parser/datadriven/StableMangaIdentityTest.kt`

**Interfaces:**
- Produces (all top-level `internal` functions in package `com.nyora.hasan72341.core.parser.datadriven`):
  - `fun legacyParserSourceName(sourceIdentity: String): String`
  - `fun canonicalDataSourceId(sourceId: String): String`
  - `fun canonicalLegacyMangaUrl(sourceName: String, mangaUrl: String): String`
  - `fun legacyMangaId(sourceName: String, mangaUrl: String): Long`
  - `fun stableMangaId(catalogueId: String, mangaUrl: String): String` = `legacyMangaId(legacyParserSourceName(catalogueId), canonicalLegacyMangaUrl(legacyParserSourceName(catalogueId), mangaUrl)).toString()`
  - `fun stableChapterId(catalogueId: String, chapterUrl: String): String` = `legacyMangaId(legacyParserSourceName(catalogueId), " chapter " + chapterUrl).toString()`
  - `fun decodeStoredSourceName(raw: String): String` (unwraps `{"name":...}` JSON up to 4 levels, strips `...MangaSourceRef.` prefixes)
  - `val LEGACY_SOURCE_RENAMES: Map<String, String>` = `data:bananascan-com→data:bananascan_com, data:hastateam-reader→data:hastateam_reader, data:cosmic-scans→data:cosmic_scans, data:komikdewasa-online→data:komikdewasa_online, data:manga-scantrad→data:manga_scantrad, data:manhwa-es→data:manhwa_es, data:mangafire-en→data:mangafire_en, data:mangafire-ja→data:mangafire_ja, data:asurascans-us→data:asurascans, data:manganato-gg→data:manganato`

- [ ] **Step 1: Write the failing tests**

```kotlin
package com.nyora.hasan72341.core.parser.datadriven

import org.junit.Assert.assertEquals
import org.junit.Test

class StableMangaIdentityTest {

    @Test
    fun legacyIdMatchesTheJavaScriptBundleHash() {
        assertEquals("3412299933579011492", stableMangaId("mangadex", "/title/abc"))
        assertEquals("-9055357649434380553", stableMangaId("bananascan_com", "/manga/x"))
        assertEquals("7296953528379950235", stableMangaId("manganato", "/manga/martial-peak"))
        assertEquals("-7227368456062652028", stableMangaId("HWAGO", "/manga/y"))
    }

    @Test
    fun chapterIdKeepsTheBundleConvention() {
        assertEquals("-6526893976154477273", stableChapterId("DANKE", "/read/manga/x/1/"))
    }

    @Test
    fun retiredAsuraRowsHashLikeTheParserEnumWithoutTheHost() {
        assertEquals("ASURASCANS_US", legacyParserSourceName("asurascans"))
        assertEquals("3717704593480770000", stableMangaId("asurascans", "/comics/solo-leveling"))
        assertEquals("3717704593480770000", stableMangaId("asurascans_us", "https://asurascans.com/comics/solo-leveling"))
    }

    @Test
    fun webtoonsHashesTheTitleNumber() {
        assertEquals("1411467923069797397", stableMangaId("webtoons", "/en/x/list?title_no=12345&x=1"))
    }

    @Test
    fun parserNameBridgesKeepHistoricalSpellings() {
        assertEquals("MANGANELO_COM", legacyParserSourceName("data:manganelo"))
        assertEquals("MANGAFIRE_ESLA", legacyParserSourceName("MANGAFIRE_ES_LA"))
        assertEquals("HMANGABAT", legacyParserSourceName("mangabat"))
        assertEquals("KOMIKINDO_INFO", legacyParserSourceName("mangasusuku"))
        assertEquals("asurascans", canonicalDataSourceId("ASURASCANS_US"))
        assertEquals("hiperdex", canonicalDataSourceId("HIPERDEX"))
    }

    @Test
    fun storedSourceNamesUnwrapNestedJson() {
        assertEquals("data:mangadex", decodeStoredSourceName("{\"name\":\"{\\\"name\\\":\\\"data:mangadex\\\"}\"}"))
        assertEquals("data:mangadex", decodeStoredSourceName("com.x.MangaSourceRef.data:mangadex"))
        assertEquals("data:mangadex", decodeStoredSourceName("data:mangadex"))
    }
}
```

- [ ] **Step 2: Run to verify it fails**

Run: `./gradlew :app:testDebugUnitTest --tests "com.nyora.hasan72341.core.parser.datadriven.StableMangaIdentityTest" -q --console=plain`
Expected: compilation failure (functions undefined).

- [ ] **Step 3: Implement**

Port `nyora-shared-datadriven/src/jvmMain/.../extension/LegacyMangaId.kt` (`legacyMangaId`, `canonicalLegacyMangaUrl`, `legacyParserSourceName`, `canonicalDataSourceId`) verbatim, then add `stableMangaId`, `stableChapterId`, `decodeStoredSourceName` (copy from the sibling's `StableMangaIdentity.kt`, using `org.json.JSONObject` instead of kotlinx to avoid a new dependency) and the `LEGACY_SOURCE_RENAMES` map. `canonicalDataSourceId` returns the lower-cased id in the `else` branch (as the shared version does).

- [ ] **Step 4: Run to verify it passes**, then **Step 5: Commit**

```bash
git add -A && git commit -q -m "feat(sources): add the legacy manga identity helpers shared with desktop and web"
```

---

### Task 4: Catalogue model and loader

**Files:**
- Create: `app/src/main/kotlin/com/nyora/hasan72341/core/model/DataDrivenMangaSource.kt`
- Create: `app/src/main/kotlin/com/nyora/hasan72341/core/parser/datadriven/DataDrivenCatalogue.kt`
- Create: `app/src/main/kotlin/com/nyora/hasan72341/core/parser/datadriven/DataDrivenCatalogueParser.kt`
- Create: `app/src/main/kotlin/com/nyora/hasan72341/core/parser/datadriven/DataDrivenSourceDef.kt` (port of `origin/main:.../datadriven/DataDrivenSourceDef.kt`, reading `ContentType` from the row instead of hard-coding `MANGA`)
- Test: `app/src/test/kotlin/com/nyora/hasan72341/core/parser/datadriven/DataDrivenCatalogueParserTest.kt`

**Interfaces:**
- Produces:

```kotlin
data class DataDrivenMangaSource(
    val catalogueId: String,          // row id as written in the catalogue
    val engineKey: String,
    val title: String,
    override val locale: String,
    val nsfw: Boolean,
    val domain: String,               // after SourcePatches.DOMAIN_OVERRIDES
    override val contentType: ContentType,
    val config: Map<String, Any?>,
    val pageSize: Int,
    val antiBot: String?,
    val cfWall: String?,
) : MangaSource, ContentSource {
    override val name: String get() = "data:" + catalogueId.lowercase(Locale.ROOT)
    val legacyParserName: String get() = legacyParserSourceName(catalogueId)
}

object DataDrivenCatalogueParser {
    /** Throws IllegalArgumentException on malformed input; never returns an empty list for a non-empty catalogue silently. */
    fun parse(json: String): List<DataDrivenMangaSource>
    val NATIVE_BACKED_ENGINES: Set<String>   // "mangafire", "mangaplus"
}

@Singleton class DataDrivenCatalogue @Inject constructor(@ApplicationContext context: Context) {
    val sources: List<DataDrivenMangaSource>          // browsable, current snapshot
    fun find(name: String): DataDrivenMangaSource?     // by "data:<id>" (case-insensitive id)
    fun replace(json: String): Int                     // validates with the parser, swaps snapshot, writes cache file; throws on invalid
    val revision: Long
}
```

- [ ] **Step 1: Write the failing parser tests**

Fixture `app/src/test/resources/datadriven/catalogue-sample.json`: 7 rows — `HIPERDEX` (madara, ok), `komikzoid` (animebootstrap, cfWall B), `DEADONE` (madara, `"broken": true`), `TMOMANGA` (madara, ok in JSON but listed in `SourcePatches.DEAD_SOURCES`), `asurascans_us` (retired), `MANGAFIRE_EN` (engine `mangafire`), `dupe` twice (second with id `DUPE`), and one row with engine `nonexistent`.

```kotlin
class DataDrivenCatalogueParserTest {
    private val sample = javaClass.getResource("/datadriven/catalogue-sample.json")!!.readText()

    @Test fun keepsSupportedLiveRows() {
        val ids = DataDrivenCatalogueParser.parse(sample).map { it.name }
        assertEquals(listOf("data:hiperdex", "data:komikzoid", "data:mangafire_en"), ids)
    }
    @Test fun rejectsDuplicateIds() {
        assertThrows(IllegalArgumentException::class.java) { DataDrivenCatalogueParser.parse(sample.replace("\"DUPE\"", "\"dupe\"")) }
    }
    @Test fun appliesDomainAndTitlePatches() {
        val astra = DataDrivenCatalogueParser.parse(row(id = "ASTRASCANS", domain = "astrascans.com")).single()
        assertEquals("astracomic.com", astra.domain); assertEquals("Astra Comic", astra.title)
    }
    @Test fun wallBRowsStayBrowsableOnAndroid() { assertTrue(DataDrivenCatalogueParser.parse(sample).any { it.cfWall == "B" }) }
    @Test fun malformedIdIsRejected() { assertThrows(IllegalArgumentException::class.java) { DataDrivenCatalogueParser.parse(row(id = "bad id")) } }
    @Test fun emptySourcesArrayIsRejected() { assertThrows(IllegalArgumentException::class.java) { DataDrivenCatalogueParser.parse("{\"sources\":[]}") } }
    @Test fun bundledCatalogueParses() {
        val bundled = java.io.File("../data/catalogue.json").takeIf { it.isFile } ?: java.io.File("../../nyora-shared-datadriven/data/catalogue.json")
        val sources = DataDrivenCatalogueParser.parse(bundled.readText())
        assertTrue(sources.size > 500)
        assertTrue(sources.none { it.name != it.name.lowercase() })
        assertEquals(1, sources.count { it.name == "data:manganato" })
    }
}
```

Duplicate detection is case-insensitive (`dupe` vs `DUPE` in the fixture must throw), matching the shared parser; the fixture's `dupe`/`DUPE` pair therefore belongs in the "rejects" test, not the sample used by the other tests — split the fixture into `catalogue-sample.json` (no duplicates) and build the duplicate case inline.

- [ ] **Step 2: Run, verify failure. Step 3: Implement**

Parser rules (port of shared `DataDrivenCatalog.parseCatalog` + Android gating):
1. `JSONObject(json).optJSONArray("sources")` required and non-empty.
2. id must match `[A-Za-z0-9][A-Za-z0-9._-]*`; lower-cased id must be unique.
3. Skip when `optBoolean("broken")` unless engine ∈ `NATIVE_BACKED_ENGINES`; skip when `SourcePatches.DEAD_SOURCES` contains `DD_<id>` or `<id>` case-insensitively; skip when `canonicalDataSourceId(id) != id.lowercase()`; skip when `!EngineRegistry.supports(engine) && engine !in NATIVE_BACKED_ENGINES`.
4. Domain = `SourcePatches.DOMAIN_OVERRIDES` lookup by `DD_<id>` then bare id (case-insensitive) else row domain, sanitized (`substringAfter("://").substringBefore('/')`). Title likewise from `TITLE_OVERRIDES`.
5. `config` = row `config` object converted to `Map<String, Any?>` (nested maps/lists, numbers as Int when integral), plus `pageSize` if absent; also copy `antiBot`, `cfWall`, `needsCustomLogic`, `availableContentTypes` into `config` so `rawConfig` has them (the shared code reads `rawConfig["cfWall"]`).
6. `contentType` = row `contentType` mapped to the app's `ContentType` (`HENTAI` → `HENTAI_MANGA`, unknown → `MANGA`).

`DataDrivenCatalogue`: on init read `filesDir/datadriven-catalogue.json` if present and parseable, else the asset `nyora/catalogue.json` via `context.assets.open`. Hold `@Volatile private var snapshot: Snapshot(entries, byName, revision)`. `replace()` parses first, then swaps and writes the cache file atomically (`.tmp` + rename). Add a small `AndroidEntryPoint`-free accessor: it is a Hilt singleton; where a Hilt-less place needs it (`MangaSource(name)` factory in `core/model/MangaSource.kt`), use a `companion object { @Volatile var instance: DataDrivenCatalogue? }` set in `init`.

- [ ] **Step 4: Run tests, Step 5: Commit** `feat(sources): parse the data-driven catalogue into canonical data: sources`

---

### Task 5: Engine context, generic repository and factory wiring

**Files:**
- Create: `app/src/main/kotlin/com/nyora/hasan72341/core/parser/datadriven/AndroidEngineContext.kt` (port of `origin/main` version; `HttpResponse` construction must match this data revision's constructor: `HttpResponse(url, code, body, headers, bodyBytes)` — read `data/engine/SourceEngine.kt`)
- Create: `app/src/main/kotlin/com/nyora/hasan72341/core/parser/DataDrivenMangaRepository.kt`
- Modify: `app/src/main/kotlin/com/nyora/hasan72341/core/parser/MangaRepository.kt` (add `interface DomainAwareRepository { val domain: String }`, `data class MangaPageRequest(val url: String, val headers: Map<String, String> = emptyMap())`, default `suspend fun getPageRequest(page: MangaPage): MangaPageRequest`, factory branch for `DataDrivenMangaSource`)
- Modify: `app/src/main/kotlin/com/nyora/hasan72341/core/network/CommonHeadersInterceptor.kt:44-53` (Referer from `(repository as? DomainAwareRepository)?.domain`)
- Modify: `app/src/main/kotlin/com/nyora/hasan72341/reader/domain/PageLoader.kt:310-330`, `details/ui/pager/pages/MangaPageFetcher.kt:56-76`, `download/ui/worker/DownloadWorker.kt:238` (use `repo.getPageRequest(page)` and pass its headers to `createPageRequest`)
- Modify: `app/src/main/kotlin/com/nyora/hasan72341/core/model/MangaSource.kt` (`MangaSource(name)`: `data:` → `DataDrivenCatalogue.instance?.find(name) ?: AnonymousMangaSource(name)`; `getTitle`, `getSummary`, `isNsfw`, `getLocale` handle `DataDrivenMangaSource`)
- Test: `app/src/test/kotlin/com/nyora/hasan72341/core/parser/DataDrivenMangaRepositoryTest.kt`

**Interfaces:**
- Consumes: Task 3 identity functions, Task 4 `DataDrivenMangaSource`/`toSourceDef()`.
- Produces: `class DataDrivenMangaRepository(source: DataDrivenMangaSource, okHttpClient: OkHttpClient, cache: MemoryContentCache, settings: SourceSettings, engineFactory: (SourceDef, EngineContext) -> SourceEngine = EngineRegistry::create-by-key) : CachingMangaRepository, DomainAwareRepository`.

- [ ] **Step 1: Write the failing repository tests** with a fake `SourceEngine` injected through `engineFactory`:

```kotlin
class DataDrivenMangaRepositoryTest {
    private val source = DataDrivenMangaSource("HIPERDEX", "madara", "HiperToon", "en", true, "hiperdex.com", ContentType.HENTAI_MANGA, emptyMap(), 36, null, null)

    @Test fun listMapsOffsetToPageAndStampsLegacyIds() = runBlocking {
        val engine = FakeEngine(popular = listOf(EngineManga(id = "/manga/x", title = "X", url = "/manga/x")))
        val repo = repository(engine)
        val list = repo.getList(offset = 72, order = SortOrder.POPULARITY, filter = null)
        assertEquals(2, engine.lastPage)
        assertEquals(stableMangaId("HIPERDEX", "/manga/x"), list.single().id)
        assertEquals(MangaSourceRef.Data("data:hiperdex"), list.single().source)
        assertEquals("https://hiperdex.com/manga/x", list.single().publicUrl)
    }
    @Test fun updatedOrderUsesLatest() = runBlocking { ...; repo.getList(0, SortOrder.UPDATED, null); assertTrue(engine.latestCalled) }
    @Test fun queryAndTagsUseSearch() = runBlocking { ...; repo.getList(0, null, MangaListFilter(query = "solo")); assertEquals("solo", engine.lastQuery) }
    @Test fun detailsKeepMangaIdAndDeriveChapterIds() = runBlocking {
        val chapter = EngineChapter(id = "/c/1", url = "/manga/x/c1", number = 1f, title = "1")
        val engine = FakeEngine(details = EngineManga(id = "/manga/x", title = "X", url = "/manga/x", chapters = listOf(chapter)))
        val manga = repository(engine).getDetails(Manga(id = "keep", title = "X", url = "/manga/x", source = MangaSourceRef.Data("data:hiperdex")))
        assertEquals("keep", manga.id)
        assertEquals(stableChapterId("HIPERDEX", "/manga/x/c1"), manga.chapters.single().id)
        assertEquals("", manga.chapters.single().title)   // title equal to the number is dropped
    }
    @Test fun pageRequestMergesRefererPageAndResolvedHeaders() = runBlocking {
        val engine = FakeEngine(resolved = ImageRequest("https://cdn/x.jpg", mapOf("X-Nyora-Mangaplus-Key" to "ab")))
        val request = repository(engine).getPageRequest(MangaPage(url = "/p/1", headers = mapOf("Cookie" to "c"), source = source))
        assertEquals("https://cdn/x.jpg", request.url)
        assertEquals(mapOf("Referer" to "https://hiperdex.com/", "Cookie" to "c", "X-Nyora-Mangaplus-Key" to "ab"), request.headers)
    }
    @Test fun domainOverrideFromSettingsWins() { ... SourceSettings fake returning "mirror.example" → repo.domain == "mirror.example" }
}
```

`SourceSettings` needs a `Context`; make the repository take a `domainOverride: () -> String?` lambda (the factory passes `{ SourceSettings(context, source)[ConfigKey.Domain(source.domain)].takeIf { it != source.domain } }`) so tests need no Android context. `MemoryContentCache` is a plain class in `core/cache` — check its constructor; if it needs Android, pass a no-op subclass or make the repository accept `MemoryContentCache?`.

- [ ] **Step 2: Run, verify failure. Step 3: Implement**

Repository semantics (from the spec):
- `page = offset / pageSize` (pageSize from the source, default 20 when ≤ 0).
- Search when `filter.query` non-blank or any of tags/tagsExclude/states/types/contentRating non-empty or `year > 0` or `author` non-null; else `UPDATED`/`NEWEST` → `getLatest`, else `getPopular`.
- Filter mapping: app `MangaListFilter` (kotatsu-parsers-redo type) → engine `MangaListFilter` (`app.nyora.core.model`): tags/tagsExclude by `key`+`title` with `source = catalogueId`; states by enum `name` (skip `RESTRICTED`); types via `ContentType.name` when an engine constant with that name exists; contentRating by name; `year`, `author`, `locale` passed through.
- Manga mapping (from shared `toShared`): `id = stableMangaId(catalogueId, url)`, `publicUrl = publicUrl.ifBlank { absolute(url) }`, `isNsfw = isNsfw || source.nsfw || contentRating == ADULT`, cover/largeCover absolutized against `https://<domain>`, `source = MangaSourceRef.Data(source.name)`, tags, authors, altTitles, state, description, chapters mapped with `id = stableChapterId(catalogueId, chapter.url)`, title cleared when it equals the number display, `index` = position.
- `getDetailsImpl(manga)`: engine stub `EngineManga(id = manga.url, title = manga.title, url = manga.url)`, result `.copy(id = manga.id)`.
- `getPagesImpl(chapter)`: engine chapter built from the app chapter (id, url, number, volume, scanlator, uploadDate, branch); pages → `MangaPage(url, headers = page.headers, id = page.id, index, preview, source = source)`.
- `getPageUrl(page)` = `getPageRequest(page).url`; `getPageRequest(page)`: `engine.resolvePageImageRequest(EnginePage(url = page.url, id = page.id.ifEmpty { page.url }, headers = page.headers))`, headers = Referer + `page.headers` + resolved headers (later wins). Wrap `UnsupportedImageRequestException` in `IllegalStateException` with the engine message.
- `sortOrders` = engine `availableSortOrders` mapped by name into the app's `SortOrder`, defensively; `defaultSortOrder` backed by `SourceSettings` when available else `POPULARITY`; `filterCapabilities` from engine capabilities; `getFilterOptions()` = `MangaListFilterOptions(availableTags = engine.getAvailableTags() mapped, availableStates = EnumSet of app states minus RESTRICTED, availableContentTypes from config "availableContentTypes" when present)`.
- `getRelatedMangaImpl` → empty.

Factory: inject `@MangaHttpClient okHttpClient` and `DataDrivenCatalogue`; branch order in `createRepository`: `TestMangaSource`, then `is DataDrivenMangaSource -> DataDrivenMangaRepository(...)`, then names starting with `data:` resolved through `catalogue.find(name)`. Keep the JavaScript branches compiling until Task 6 removes them.

- [ ] **Step 4: Run tests and compile. Step 5: Commit** `feat(sources): run catalogue sources on the bundled data-driven engine`

---

### Task 6: Switch the app to the catalogue and remove the JavaScript runtime

**Files:**
- Modify: `app/src/main/kotlin/com/nyora/hasan72341/explore/data/MangaSourcesRepository.kt` (`allMangaSources: Set<MangaSource> = catalogue.sources.toSet()`, locale filter on `ContentSource.locale`, `toMangaSourceOrNull` via `catalogue.find` or `LEGACY_SOURCE_RENAMES`)
- Modify: `core/parser/favicon/FaviconFetcher.kt` (`is DomainAwareRepository -> fetchDomainFavicon(repo.domain)`; rename `fetchJsFavicon`), `remotelist/ui/RemoteListViewModel.kt` (`is DomainAwareRepository -> repo.domain`), `settings/about/AboutSettingsFragment.kt` (summary = catalogue source count and revision; "check for updates" calls `CatalogueRefreshWorker.runNow`), `core/BaseApp.kt` (schedule `CatalogueRefreshWorker` instead of `ParserOtaWorker`)
- Create: `app/src/main/kotlin/com/nyora/hasan72341/core/parser/datadriven/CatalogueRefreshWorker.kt` (`@HiltWorker`, periodic 24 h with `NetworkType.CONNECTED`, fetches `https://raw.githubusercontent.com/nyora-manga/nyora-data-driven/main/catalogue.json` through `@BaseHttpClient`, `catalogue.replace(body)`; result failure on any exception; `companion object { fun schedule(context); suspend fun runNow(context): Result<Int> }`)
- Delete: `app/src/main/kotlin/com/nyora/hasan72341/js/` (all 6 files), `app/src/main/assets/parsers.bundle.js`, `app/src/main/assets/parsers_sources.json`
- Modify: `app/build.gradle` (remove `implementation libs.quickjs.kt`), `gradle/libs.versions.toml` (remove `quickjsKt` and `quickjs-kt`), `app/proguard-rules.pro` (remove any quickjs rules), strings/prefs referencing the parser OTA (`R.string.parsers_updated_restart`, `parsers_already_current` keep or repurpose; `pref_about.xml` entry `about_parser_info` title becomes "Source catalogue")
- Modify tests: `app/src/test/.../NyoraSourceIdentityMappingTest.kt` (replace `NyoraJsMangaSource` with `DataDrivenMangaSource("MANGADEX", ...)` and assert `name == "data:mangadex"`)

**Interfaces:**
- Consumes: Task 4 `DataDrivenCatalogue`, Task 5 `DomainAwareRepository`.

- [ ] **Step 1: Make the switch, delete the JavaScript files, fix every compile error** (`grep -rn "NyoraJs\|ParserOtaWorker\|quickjs" app/src gradle app/build.gradle` must return nothing).
- [ ] **Step 2: Compile, run the whole unit test suite** (`./gradlew :app:testDebugUnitTest -q --console=plain`), expected green.
- [ ] **Step 3: Assemble** `./gradlew :app:assembleDebug -q --console=plain` and confirm `unzip -l app/build/outputs/apk/debug/app-debug.apk | grep -c libquickjs` prints `0` and `unzip -l ... | grep nyora/catalogue.json` prints one line.
- [ ] **Step 4: Commit** `feat(sources): serve the data-driven catalogue and remove the JavaScript parser runtime`

---

### Task 7: Native adapters and interceptors

**Files:**
- Create: `core/parser/NatoMangaRepository.kt` (port of sibling file; identity via `stableMangaId(source.catalogueId, path)` / `stableChapterId`, `MangaSourceRef.Data(source.name)`, domain from `SourcePatches.DOMAIN_OVERRIDES["DD_<id>"]` → catalogue → built-in map; `DEFAULT_DOMAIN = "www.natomanga.com"`)
- Create: `core/parser/ToonDexMangaRepository.kt` (port of sibling; serves `data:toonily_me` and `data:beehentai`; uses `__NEXT_DATA__` page extraction as the shared `ToonDexExtensionService` does — read that file and match it where the sibling is older)
- Create: `core/parser/MangaFireMangaRepository.kt` + `core/parser/MangaFireVrf.kt` (port of sibling + shared `MangaFireVrf.kt`; one shared catalogue per language; language from `catalogueId` suffix as in shared `mangaFireLanguageCode`)
- Create: `core/parser/MangaPlusMangaRepository.kt` + `core/parser/datadriven/ProtoMessage.kt` (port of shared `MangaPlusExtensionService` + `Protobuf.kt`; language id from `catalogueId.substringAfterLast('_')` via the shared `LANGUAGES` map; pages carry `X-Nyora-Image-Key`)
- Create: `core/network/MangaPlusImageInterceptor.kt` (application interceptor: if request has `X-Nyora-Image-Key` or `X-Nyora-Mangaplus-Key`, strip it, proceed, XOR the body bytes with the hex key repeated, return a rebuilt response with `image/jpeg` when the upstream type is `application/octet-stream`)
- Create: `core/network/MadaraChapterFix.kt` (verbatim port of shared `MadaraChapterFix.kt` as an `Interceptor` object; make `mangaIdOf`/`extractMangaId` `internal`)
- Modify: `core/network/NetworkModule.kt:93-100` (add `addInterceptor(MadaraChapterFix)` and `addInterceptor(MangaPlusImageInterceptor())` to the manga client)
- Modify: `core/parser/MangaRepository.kt` factory: before the generic branch route `engineKey == "mangafire"` → MangaFire, `engineKey == "mangaplus"` → MangaPlus, `name in NatoMangaRepository.SOURCE_NAMES` → Nato, `name in ToonDexMangaRepository.SOURCE_NAMES` → ToonDex
- Tests: `core/network/MangaPlusImageInterceptorTest.kt` (MockWebServer from `okhttp-mockwebserver`? not a dependency — use an `Interceptor.Chain` fake returning a `Response` built with `ResponseBody.create`; assert decoded bytes and header removal), `core/network/MadaraChapterFixTest.kt` (port the assertions from shared `jvmTest` `MadaraChapterFixTest` if present; otherwise test `extractMangaId` and `mangaIdOf`), `core/parser/datadriven/ProtoMessageTest.kt` (hand-built bytes: field 1 varint 300, field 2 string "ab", nested message)

**Interfaces:**
- Consumes: Task 3, Task 4, Task 5 (`DomainAwareRepository`, `MangaPageRequest`).
- Produces: `NatoMangaRepository.SOURCE_NAMES = setOf("data:manganato","data:manganelo","data:mangakakalot","data:mangakakalottv","data:mangabat")`, `ToonDexMangaRepository.SOURCE_NAMES = setOf("data:toonily_me","data:beehentai")`.

- [ ] **Step 1: Write the three unit tests (failing). Step 2: Port the code. Step 3: Tests green, compile, `assembleDebug`.**
- [ ] **Step 4: Live check (network):** with `adb` unavailable this task ends at unit level; the emulator smoke in Task 12 covers MangaNato browse/read.
- [ ] **Step 5: Commit** `feat(sources): port the native MangaFire, MangaNato, ToonTop and MANGA Plus adapters and the Madara chapter recovery`

---

### Task 8: Database migrations 32→33 (no SHA-256 re-key) and 33→34 (source renames)

**Files:**
- Modify: `core/db/migrations/Migration32To33.kt` (remove `canonicalizeMangaIdentities`; keep table creation, the `sources` rewrite, and rewrite `manga.source` for `JS_` rows to `data:` + lower-case + `_`→`-` **without** touching `manga_id`; keep the `MIHON_`/numeric purge)
- Create: `core/db/migrations/Migration33To34.kt`
- Create: `core/db/migrations/SourceRenames.kt` (pure functions used by the migration and tests: `fun renamedSource(stored: String): String?` handling bare and `{"name":...}` forms via `LEGACY_SOURCE_RENAMES`; `fun rekeyedMangaId(newSourceName: String, url: String): String` = `stableMangaId(newSourceName.removePrefix("data:"), url)`)
- Modify: `core/db/MangaDatabase.kt` (`DATABASE_VERSION = 34`, add `Migration33To34()`), and copy `app/schemas/com.nyora.hasan72341.core.db.MangaDatabase/33.json` to `34.json` (schema unchanged; Room exports it on build — verify the file exists after `assembleDebug`)
- Modify: `core/prefs/SourceSettings.kt` companion: `fun migrateRenamedPreferenceFiles(context: Context)` copying `shared_prefs/<old>.xml` → `<new>.xml` when the old exists and the new does not; call it once from `BaseApp.onCreate` guarded by a boolean pref `source_prefs_renamed_v34`
- Test: `core/db/migrations/SourceRenamesTest.kt`

**Interfaces:**
- Consumes: Task 3 `LEGACY_SOURCE_RENAMES`, `stableMangaId`.

- [ ] **Step 1: Failing tests**

```kotlin
class SourceRenamesTest {
    @Test fun bareAndJsonSourcesAreRenamed() {
        assertEquals("data:bananascan_com", renamedSource("data:bananascan-com"))
        assertEquals("{\"name\":\"data:mangafire_en\"}", renamedSource("{\"name\":\"data:mangafire-en\"}"))
        assertNull(renamedSource("data:mangadex"))
    }
    @Test fun manganatoGgRowsRekeyToTheManganatoIdentity() {
        assertEquals("7296953528379950235", rekeyedMangaId("data:manganato", "/manga/martial-peak"))
    }
    @Test fun renamedSpellingsKeepTheirMangaIds() {
        assertEquals(stableMangaId("bananascan-com", "/manga/x"), rekeyedMangaId("data:bananascan_com", "/manga/x"))
    }
}
```

- [ ] **Step 2: Implement `Migration33To34`**

For each pair in `LEGACY_SOURCE_RENAMES`: `UPDATE OR IGNORE sources SET source = new WHERE source = old` then `DELETE FROM sources WHERE source = old`; `UPDATE manga SET source = new WHERE source = old`; `UPDATE manga SET source = '{"name":"new"}' WHERE source = '{"name":"old"}'`. For `data:manganato-gg` (and `data:asurascans-us` where the URL host must be stripped) additionally re-key: select `manga_id, url` of affected rows, compute `rekeyedMangaId`, and when different run the same dependent-table copy that the old `canonicalizeMangaIdentities` performed (`INSERT OR IGNORE INTO manga ... SELECT ...`, `UPDATE OR IGNORE <table> SET manga_id`, delete old rows) with `PRAGMA defer_foreign_keys = ON`. Dependent tables: history, favourites, preferences, tracks, track_logs, suggestions, bookmarks, scrobblings, stats, local_index.

- [ ] **Step 3: Tests green, `assembleDebug`, confirm `app/schemas/.../34.json` exists and is identical to `33.json` except the version.**
- [ ] **Step 4: Commit** `fix(db): keep legacy manga ids across the schema 33 upgrade and rename catalogue source spellings in 34`

---

### Task 9: Backup materializer and sync identity alignment

**Files:**
- Modify: `backups/data/NyoraRoomPortableMaterializer.kt:31-60` (local id = `identityMap.findLocalKey("manga", item.id) ?: stableMangaId(item.sourceId.removePrefix("data:"), item.contentKey)`; record `("manga", item.id, localId)`; use `localId` for the manga row and for chapters/history/favourites/bookmarks/tracks keyed by `item.mangaId` through a `portableToLocal` map)
- Modify: `backups/data/NyoraRoomBackupProjector.kt:23-26` (unchanged logic, but record `("manga", portableId, row.id)` in the identity map when absent so export and restore agree)
- Modify: `sync/supabase/SupabaseSync.kt` `pullManga` and every `pull*` that reads `manga_id` (`canonicalPulledMangaId(remoteId)` = alias map filled in `pullManga`: decode `source_ref`, if it is a `data:` source compute `stableMangaId(id, url)` and alias remote→canonical; upsert the manga row under the canonical id; collapse duplicates by newest `updated_at` preferring the already-canonical row). `pullAll` clears the alias map first.
- Tests: extend `NyoraRestorePlannerTest`/`NyoraBackupFlowTest` fixtures where they assert `manga_id == portable id`; add `sync/supabase/SupabasePullAliasTest.kt` for the alias function (pure): remote row `{id:"abc", url:"/manga/x", source_ref:"{\"name\":\"data:hiperdex\"}"}` → canonical `stableMangaId("hiperdex","/manga/x")`, and a `LOCAL`/`UNKNOWN` source keeps `abc`.

**Interfaces:**
- Consumes: Task 3.

- [ ] **Step 1: Run the existing backup and sync tests to see which assert the old contract; Step 2: write the new failing tests; Step 3: implement; Step 4: full unit suite green; Step 5: commit** `fix(backup,sync): map portable manga ids to the legacy local identity`

---

### Task 10: Adaptive layout foundations

**Files:**
- Modify: `core/ui/BaseActivity.kt:53-66` (remove the `fontScale`/`densityDpi` override; keep the locale handling)
- Create: `core/ui/util/WindowSizeClasses.kt`

```kotlin
enum class WindowWidthClass { COMPACT, MEDIUM, EXPANDED }
enum class WindowHeightClass { COMPACT, MEDIUM, EXPANDED }
data class WindowSizeClasses(val width: WindowWidthClass, val height: WindowHeightClass) {
    val isAtLeastMediumWidth get() = width != WindowWidthClass.COMPACT
    companion object {
        fun of(activity: Activity): WindowSizeClasses {
            val metrics = WindowMetricsCalculator.getOrCreate().computeCurrentWindowMetrics(activity)
            val density = activity.resources.displayMetrics.density
            return fromDp(metrics.bounds.width() / density, metrics.bounds.height() / density)
        }
        fun fromDp(widthDp: Float, heightDp: Float) = WindowSizeClasses(
            width = when { widthDp < 600f -> WindowWidthClass.COMPACT; widthDp < 840f -> WindowWidthClass.MEDIUM; else -> WindowWidthClass.EXPANDED },
            height = when { heightDp < 480f -> WindowHeightClass.COMPACT; heightDp < 900f -> WindowHeightClass.MEDIUM; else -> WindowHeightClass.EXPANDED },
        )
    }
}
val Activity.windowSizeClasses: WindowSizeClasses get() = WindowSizeClasses.of(this)
val Fragment.windowSizeClasses: WindowSizeClasses get() = WindowSizeClasses.of(requireActivity())
```

- Create: `app/src/main/res/values-w840dp/dimens.xml` (`preferred_grid_width` 160dp), `values-w840dp/integers.xml` (`explore_buttons_columns` 6)
- Modify: `AndroidManifest.xml` `<application ... android:resizeableActivity="true">`
- Modify runtime tablet checks to the window class where they gate behaviour, not resource choice: `core/ui/sheet/BaseAdaptiveSheet.kt:96` (dialog vs bottom sheet → `windowSizeClasses.isAtLeastMediumWidth`), `core/ui/sheet/AdaptiveSheetHeaderBar.kt:53`, `reader/ui/ScrollTimerControlView.kt:56`, `settings/RootSettingsFragment.kt:54`; leave `is_tablet` for the three fragments that only pick a layout.
- Test: `core/ui/util/WindowSizeClassesTest.kt` (`fromDp(599f, 800f)` compact/medium, `fromDp(600f, 479f)` medium/compact, `fromDp(1280f, 900f)` expanded/expanded)

- [ ] Steps: failing test → implement → compile → run `:app:lintDebug` and confirm no new errors → commit `feat(ui): respect system density and drive layout decisions from window size classes`

---

### Task 11: Foldable posture support in the reader and details

**Files:**
- Create: `core/ui/util/FoldSupport.kt`

```kotlin
/** Current folding feature of the activity's window, translated to window coordinates. */
class FoldSupport(private val activity: ComponentActivity) {
    val fold: StateFlow<FoldingFeature?>   // from WindowInfoTracker.getOrCreate(activity).windowLayoutInfo(activity)
    fun start()                              // collects in lifecycleScope with repeatOnLifecycle(STARTED)
    fun hingeBoundsIn(view: View): Rect?     // fold.bounds offset by the view's window location; null when no fold or not separating
    val isTabletop: Boolean get() = fold.value?.let { it.orientation == HORIZONTAL && it.state == HALF_OPENED } == true
    val isBook: Boolean get() = fold.value?.let { it.orientation == VERTICAL && it.state == HALF_OPENED } == true
}
```

- Modify: `reader/ui/ReaderActivity.kt` (replace `observeWindowLayout` with `FoldSupport`; keep the double-page auto logic; on posture change call `applyFoldPosture()`: tabletop → set `viewBinding.container` bottom padding to `container.height - hingeTop` so pages render above the hinge and move `actionsView`/`appbar_top` bottom controls into the lower half; book → when in double-page mode, pass the hinge x to the pager so the gutter aligns (`ReaderConfig`/`PagerReaderFragment` gets `fun setSpineOffset(px: Int)` that adjusts item padding), otherwise pad `container` start/end by the hinge width when `isSeparating`; flat/closed → reset)
- Modify: `details/ui/DetailsActivity.kt:349-372` (when `cardChapters != null` and book posture with a separating hinge: constrain `cardChapters` start to the hinge right edge with a `ConstraintSet` guideline `guideline_hinge` added to `layout-w600dp/activity_details.xml`)
- Modify: `layout-w600dp/activity_details.xml` (add `<androidx.constraintlayout.widget.Guideline android:id="@+id/guideline_hinge" android:orientation="vertical" app:layout_constraintGuide_percent="0.5"/>`, `card_chapters` keeps `app:layout_constraintStart_toEndOf="@id/appbar"` by default; code switches to the guideline)
- Test: `core/ui/util/FoldSupportTest.kt` for the pure posture helpers (extract `fun postureOf(orientation, state, isSeparating): Posture` enum `NONE, TABLETOP, BOOK`)

- [ ] Steps: failing test → implement → compile → manual check deferred to Task 12 → commit `feat(ui): keep reader pages and details panes clear of the hinge on foldables`

---

### Task 12: Verification on emulators

**Files:** none in the app except the fixes listed in Step 1 and anything the runs uncover; write results to `docs/android-data-driven-migration-2026-09-20.md` in the root repository (Task 13).

- [ ] **Step 1: Batched cleanup before the gates**: remove the dangling `<activity android:name="com.nyora.hasan72341.download.ui.list.DownloadsActivity" .../>` entry from `AndroidManifest.xml` (no Kotlin references it; it is the lint `MissingClass` error); confirm `testInstrumentationRunner 'com.nyora.hasan72341.HiltTestRunner'` in app/build.gradle; extend `SourceSettings.migrateRenamedPreferenceFiles` so per-source preference files named after the shipped spellings (`DD_<ID>` from v2.6–v2.7.3 installs, `JS_<ID>` from v2.1.6 installs) are moved to `data:<id>`; commit `fix: drop the dangling downloads activity and migrate per-source preference files from shipped spellings`.
- [ ] **Step 2: Static gates**: `./gradlew :engine:lintDebug :app:lintDebug -q --console=plain` → `NewApi` list empty for Kotlin files and `MissingClass` gone; `./gradlew :app:testDebugUnitTest -PversionName=2.8.0 -q --console=plain` → green; `./gradlew :app:assembleDebug -q --console=plain`.
- [ ] **Step 3: Resizable emulator**: `~/Library/Android/sdk/emulator/emulator -avd Resizable_Experimental -no-window -no-audio -no-boot-anim &`, wait for `adb wait-for-device shell getprop sys.boot_completed` = 1, `adb install -r app/build/outputs/apk/debug/app-debug.apk`, launch `com.nyora.hasan72341.debug/com.nyora.hasan72341.main.ui.MainActivity`. Discover the device states with `adb shell cmd device_state print-states` and switch with `adb shell cmd device_state state <id>` (phone, foldable open, foldable half-opened via `adb emu posture`/`adb emu fold`, tablet). For each mode screenshot home, explore, a source list, details and the reader (`adb exec-out screencap -p > file.png`, navigate with `adb shell input tap` guided by `adb shell uiautomator dump`). Save PNGs under the scratchpad and list them in the report. `adb logcat -d *:E | grep -iE "nyora|AndroidRuntime"` must be free of crashes.
- [ ] **Step 4: Older Android**: boot the `nyora-api24` AVD (Android 7.0, arm64; `-no-window -no-audio -gpu swiftshader_indirect`), install, launch; open explore, open MangaNato (`data:manganato`) and one Madara source, read a chapter, trigger the translate action once. Capture `logcat` for `FATAL EXCEPTION`. If API 24 cannot boot on this host, record that and what was possible.
- [ ] **Step 5: Real-database upgrade test**: the shipped v2.7.3 APK is at `<scratchpad>/release/27300.apk` (package `com.nyora.hasan72341`, schema 32, `DD_` sources, engine-id manga ids). On the API 24 or resizable emulator (`google_apis` images accept `adb root`): install it, add two favourites and read a chapter from a source, close the app; `adb root && adb pull /data/data/com.nyora.hasan72341/databases/ <scratchpad>/upgrade-db/` and `adb pull /data/data/com.nyora.hasan72341/shared_prefs/`; uninstall it; install `app-debug.apk` (package `com.nyora.hasan72341.debug`), launch once, force-stop, then `adb push` the pulled database files into `/data/data/com.nyora.hasan72341.debug/databases/` (same file names) and the `DD_*.xml`/`data:*.xml` preference files into its `shared_prefs/`, fix ownership with `chown` to the debug app's uid, and relaunch. Expected: the app opens with the favourites and history intact under `data:` sources, no `FATAL EXCEPTION`, and `sqlite3` (or `adb shell run-as com.nyora.hasan72341.debug sqlite3` if available) shows `sources.source` and `manga.source` only with `data:` names. Record the before/after row counts.
- [ ] **Step 6: Fix anything found, re-run the static gates, commit** `fix: address emulator verification findings` (only if changes were needed).

### Task 13: Documentation and root repository pointer

**Files:**
- Create (root repo): `docs/android-data-driven-migration-2026-09-20.md` — what changed, identity contract, migration behaviour, verification evidence table (commands, counts, emulator matrix), limits (data commit unpushed, EZmanga behind Cloudflare Wall B, THEBLANK dropped, MANGANATO_GG merged into manganato), how to push the data commit and initialize the submodule.
- Modify (root repo): `README.md` Android row if it still says "JavaScript parser bundle"; `docs/system-architecture.md` Android runtime paragraph.
- Root repo: `git add nyora-android docs/android-data-driven-migration-2026-09-20.md docs/superpowers/specs/2026-09-20-*.md docs/superpowers/plans/2026-09-20-*.md` and commit `feat(android): pin the data-driven source runtime, adaptive UI and crash fixes`.

- [ ] Steps: write the record → commit in the root repository → final `git log --oneline -12` in both repositories for the report.

---

### Task 14: Upgrade path for databases written by the shipped v2.6–v2.7.3 builds

**Files:**
- Modify: `app/src/main/kotlin/com/nyora/hasan72341/core/db/migrations/Migration32To33.kt`
- Create: `app/src/main/kotlin/com/nyora/hasan72341/core/db/migrations/LegacyMangaAliasMerge.kt` (the alias-merge SQL helpers ported from the sibling workspace's `Migration32To33`)
- Create: `app/src/main/kotlin/com/nyora/hasan72341/core/db/migrations/StoredSourceUpgrade.kt` (pure functions)
- Test: `app/src/test/kotlin/com/nyora/hasan72341/core/db/migrations/StoredSourceUpgradeTest.kt`

**Interfaces:**
- Consumes: `decodeStoredSourceName`, `canonicalDataSourceId`, `LEGACY_SOURCE_RENAMES`, `stableMangaId`, `canonicalLegacyMangaUrl`, `legacyParserSourceName` (Task 3).
- Produces: `internal fun upgradedStoredSourceName(raw: String): String?` — `DD_<ID>` (bare or `{"name":...}`) → `data:<canonicalDataSourceId(id)>`; `JS_<ID>` → `data:<id lower-cased>` then `LEGACY_SOURCE_RENAMES`; already-canonical `data:` → itself after renames; `LOCAL`/`UNKNOWN` → null (untouched); `MIHON_*`, `mihon:*`, numeric → null (left for the existing purge). `internal fun upgradedMangaId(storedSourceName: String, url: String): String` = `stableMangaId(<id after data:>, url)` for data sources.

Why: every release from v2.6 to v2.7.3 was built from the remote `main` lineage, whose schema-32 databases store sources as `DD_<catalogue id>` (bare and JSON-wrapped) and manga ids as the engine's relative href or `<source>|<url>`; v2.1.6 installs store `JS_<ID>`. Schema 33 never shipped, so `Migration32To33` is the one place both shapes are upgraded.

- [ ] **Step 1: Failing tests**

```kotlin
class StoredSourceUpgradeTest {
    @Test fun ddAndJsSpellingsBecomeCanonicalDataNames() {
        assertEquals("data:hiperdex", upgradedStoredSourceName("DD_HIPERDEX"))
        assertEquals("data:hiperdex", upgradedStoredSourceName("{\"name\":\"DD_HIPERDEX\"}"))
        assertEquals("data:asurascans", upgradedStoredSourceName("DD_ASURASCANS_US"))
        assertEquals("data:bananascan_com", upgradedStoredSourceName("JS_BANANASCAN_COM"))
        assertEquals("data:manganato", upgradedStoredSourceName("JS_MANGANATO_GG"))
        assertEquals("data:mangadex", upgradedStoredSourceName("data:mangadex"))
        assertNull(upgradedStoredSourceName("LOCAL"))
        assertNull(upgradedStoredSourceName("MIHON_123"))
    }
    @Test fun mangaIdsRekeyToTheLegacyHash() {
        assertEquals("3412299933579011492", upgradedMangaId("data:mangadex", "/title/abc"))
        assertEquals("3717704593480770000", upgradedMangaId("data:asurascans", "https://asurascans.com/comics/solo-leveling"))
    }
}
```

- [ ] **Step 2: Implement.** In `Migration32To33.migrate`, after the table creation: read every `sources` row and `manga` row (`manga_id, source, url`); for each stored source compute `upgradedStoredSourceName`; rewrite `sources` (INSERT OR IGNORE new spelling with the old row's flags, delete old) and `manga.source` (write the same form the row had: bare or `{"name":"..."}`); for each data-source manga row compute `upgradedMangaId`; when it differs from `manga_id`, merge the row into the canonical id using the alias-merge helpers (port `migrateAlias`, `mergeScrobblings`, `copyByMangaId` from `/Users/hasanraza/Desktop/kotatsu/Nyora-updated-2026-08-19/nyora-android/app/src/main/kotlin/com/nyora/hasan72341/core/db/migrations/Migration32To33.kt`, keeping their collision guard: an existing canonical row is only merged when its source+url match). Keep the existing MIHON/numeric purge. `Migration33To34` stays as is (it now mostly no-ops for upgraded rows). Chapter ids inside `manga.chapters` JSON and `history.chapter_id`/`bookmarks.chapter_id` written by the shipped builds are engine ids (`/manga/x/chapter-1`-style or `<source>|chapter|<url>`); re-key them the way Task 8's 33→34 chapter re-key does when the chapter url is available in the stored `chapters` blob.
- [ ] **Step 3: Tests green; `./gradlew :app:assembleDebug -q --console=plain`; `:app:compileDebugAndroidTestKotlin`.** Commit `fix(db): upgrade databases written by the shipped v2.6–v2.7.3 builds to canonical data: sources and legacy manga ids`.

