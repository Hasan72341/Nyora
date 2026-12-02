# nyora-engine

One engine commit, every host. The Nyora source engine (`nyora-data-driven`: 49 generic and bespoke
Kotlin engines plus the catalogue that steers them) is compiled into four very different artifacts:

| target | host checkout | artifact | who runs it |
|---|---|---|---|
| `helper` | `nyora-shared-datadriven` | `build/libs/nyora-helper.jar` | the api.nyora.xyz nodes (serving `nyora-web`) and the desktop app |
| `web` | `nyora-shared-datadriven` | web-tier catalogue report | `nyora-web` has no engine; it browses through the helper |
| `desktop` | `nyora-desktop` | `vendor/helper/{data,src}` sync + `resources/helper` (jar + JRE 17) | Electron on macOS, Windows, Linux |
| `android` | `nyora-android` | `engine/build/outputs/aar/engine-release.aar` (and the APK with `--apk`) | the Android app |
| `ios` | `nyora-shared-datadriven` | engine tests on the JVM and the iOS simulator, then `NyoraEngine.xcframework` (Kotlin/Native) into `nyora-ios/vendor/nyora-engine` | the iOS app |

Each host already had working build glue (Gradle tasks, `package-helper.mjs`, the Kotlin/Native XCFramework task).
What was missing was the thing that ties them together: every host carries the engine as a `data` git
submodule, and nothing guaranteed those pins agreed, that the registry covered the catalogue, or that
a new engine reached every platform. This tool is that guarantee. It does not re-implement a build
step; it pins, checks, then calls the host's own glue and verifies what came out.

```sh
cd Nyora/nyora-engine
node bin/nyora-engine.mjs status                       # pins, dirtiness, per-platform audit
node bin/nyora-engine.mjs check --jvm                  # release gate on the helper's data checkout
node bin/nyora-engine.mjs pin origin/main              # same engine commit in helper (and so iOS) and android
node bin/nyora-engine.mjs build --target all           # every host's glue, verified
node bin/nyora-engine.mjs release --ref v2026.11.29    # pin -> check --jvm -> build all -> engine-lock.json
```

## What `check` enforces

The same rules as `EngineRegistryCoverageTest` in the engine repo, so a failure here is the failure CI
would produce:

- every `*EngineFactory` declared under `engine/` is registered in `EngineRegistry.kt`;
- every live `repo/*.json` row names an engine the registry provides (the helper and Android may still
  route a key such as `mangafire` to a native adapter, but the bundled engine exists for every host);
- every registered engine has at least one row, otherwise no client can ever reach it;
- the schema's `engine` enum lists every registered key;
- `catalogue.json` is regenerated from `repo/*.json` (`tools/build-catalogue.py --check`);
- the catalogue is complete for every platform, and only `web`/`aidoku` hide Cloudflare Wall-B.

`--jvm` adds `./gradlew test` in the engine tree. `release` always runs it.

`check` and `status` also verify the **host overlays**: `patches.json` (domain moves, renames, the
canonical dead list) is compiled by `tools/generate-overlays.py` into the engine's
`blocked-sources.json` and into a `SourcePatches.kt` inside the helper and the Android app. Those
two Kotlin copies had drifted (last regenerated 2026-07-22, 251 dead ids against 338 in the engine),
so the helper hid 23 sources every other host showed. `pin` regenerates them after the checkout and
`check` fails while they lag.

`nyora-engine vendor-desktop` produces the desktop's three vendored copies from pushed commits
with `git archive`, never from a working tree: `vendor/web` from `nyora-web` (its `main`
branch by default), `vendor/helper/src` from `nyora-shared-datadriven` and `vendor/helper/data`
from the engine. It writes each commit and the copy's git tree hash to `vendor/provenance.json`,
and the desktop's `tests/helper-vendor-provenance.test.mjs` fails if a vendored file is edited by
hand. `--desktop <dir>` targets another checkout, such as a clean worktree. The desktop build target
re-vendors `src` and `data` the same way before packaging the helper. The vendored Gradle wrapper
and build scripts stay the desktop's own.

## Platforms and Cloudflare

`audit --platform <p>` prints what a client shows and hides. The only per-platform rule is whether
the client clears a Cloudflare JavaScript interstitial (`cfWall: "B"`): the desktop (Chromium
session), Android (WebView interceptor) and iOS (hidden WKWebView solver feeding the on-device
engine) do, so they show those sources; the web app reads through the shared cloud helper and
cannot, so the helper hides them for browser callers. The gate is `CatalogueGate.kt` in the engine
repo; `lib/engine.mjs` is its port and `tests/gate.test.mjs` pins both to the same expectations.

## Adding an engine

```sh
node bin/nyora-engine.mjs new-engine shinyscans --class ShinyScans --domain shinyscans.example --name "Shiny Scans" --lang en
```

This writes `engine/ShinyScansEngine.kt` from `templates/BespokeEngine.kt.tmpl` (compiles as-is; the
TODOs are the site's routes), the registry line, `repo/shinyscans.json` and the schema enum entry.
Finish the engine, then `python3 tools/build-catalogue.py`, `./gradlew test` and
`./gradlew verifyAll --args="2 20000 shinyscans"` in the engine tree, commit, and `release --ref`
that commit: the engine lands in the helper jar, the desktop bundle, the Android AAR and the iOS
framework in one run. A new engine that lacks any of its three parts fails `check`.

## Toolchain

- **JDK 17.** `--jdk <home>`, `NYORA_JDK_DIR`, the desktop's verified runtime
  (`nyora-desktop/.runtime`, the `runtime-lock.json` pin), then `JAVA_HOME`. Homebrew's `openjdk@17`
  is skipped: it crashes with SIGBUS in `CodeHeap::allocate` on the development Mac.
- **Python 3** with `jsonschema` for `tools/validate-catalogue.py` (`pip install -r requirements-dev.txt`
  in the engine tree); `build-catalogue.py --check` needs only the standard library.
- **iOS framework:** Xcode on macOS; Gradle fetches the Kotlin/Native toolchain itself. Elsewhere
  `build --target ios` runs the engine and compat tests on the JVM and reports the framework as
  skipped. The framework is the engine's own Kotlin Multiplatform iOS target (`iosArm64`,
  `iosSimulatorArm64`, `iosX64`): the engine sources compile unchanged against Ksoup, Ktor's Darwin
  engine and pure-Kotlin ports of the `java.*`/org.json APIs they use, and recorded real pages
  replay through both the JVM and the simulator build to the same output.
- **Android:** an SDK at `ANDROID_HOME` with platform 36 and build-tools 36. The GitHub runner has it;
  locally, `sdkmanager "platforms;android-36" "build-tools;36.0.0"` from the command-line tools.

## Troubleshooting

- `e: Daemon compilation failed: Not enough memory to run compilation` from a host's Gradle build:
  the Kotlin compile daemon could not get its heap on a loaded machine. Rerun with
  `GRADLE_OPTS="-Dkotlin.compiler.execution.strategy=in-process -Xmx5g"`; the CLI passes the
  environment through to every Gradle invocation. A spurious "Cannot infer type for this parameter"
  pointing at untouched engine code is the same failure.
- `KLIB resolver: ... having incompatible ABI version` on an iOS compile: a native dependency was
  built by a newer Kotlin than the engine's. The engine pins the iOS variants it can read
  (kotlinx-serialization 1.8.1); a new dependency needs a version built by Kotlin 2.1.

## Outputs

- `build/<target>.json` per target: data commit, artifact paths and hashes, the verification that ran
  (bundled catalogue equals `data/catalogue.json`, engine factory count in the jar/AAR, the four
  `NyoraNativeEngine` class in every xcframework slice), deploy pointer and notes.
- `../engine-lock.json` after `release`: the engine commit, catalogue hash, engine list, per-platform
  counts and every host's pin. Commit it together with the submodule bumps.

The CI counterpart is `.github/workflows/engine-release.yml` at the workspace root: `check --jvm` on
Linux, helper/web/android on Linux, desktop on each OS, the iOS framework on macOS.

## Sync contract

`nyora-engine/sync/nyora-sync.schema.json` is the one definition of the manga cloud-sync wire format:
every table, column, key and tombstone the sync server (`nyora-sync-server` on the nyora VM) stores,
the last-write-wins rule, and the AniList/MAL status mapping. `nyora-engine sync gen` writes it into
every client: `web/core/sync-schema.js` (nyora-web), `NyoraSyncSchema.kt` (helper and Android) and
`NyoraSyncSchema.swift` (iOS). `nyora-engine sync check` fails while a copy is stale, and lints each
client's sync source so that every column key and table it names exists on the server, which drops
unknown columns silently. `--server` also compares the schema with the live server's models over ssh.
A server change is one schema edit, one `gen`, and one commit per client.

## Tracker contract

`nyora-engine/sync/nyora-tracker.schema.json` is the one definition of how every client talks to
AniList and MyAnimeList: the AniList GraphQL endpoint and OAuth URLs, one named, parameterised document
each for `Viewer`, search, media-with-list-entry and `SaveMediaListEntry` (each selection set is the
union of the fields any client reads), and the MAL v2 base, OAuth URLs, `/users/@me`, search (with
its 64-character query limit), manga detail with its `fields` value, and the `PATCH` list-status
update with `is_rereading`. Client ids and secrets stay in each client. `sync gen` writes it as
`NyoraTrackerContract.kt` (helper and Android), `NyoraTrackerContract.swift` (iOS) and
`electron/tracker-contract.cjs` (desktop); `sync check` fails while a copy is stale or a tracker
source still inlines an AniList query, an AniList/MAL endpoint or a MAL fields list. Unset AniList
variables are left out of the request rather than sent as null, so the argument stays absent.

## Mobile SDK

The mobile compiler takes one clean shared-host checkout with its selected `data/` checkout and records their exact Git revisions, the compiler revision, and SHA-256 digests of `catalogue.json`, `blocked-sources.json`, and `patches.json`. Android compiles the source tree directly with the shared helper-protocol dispatcher and an Android networking adapter. iOS uses the shared host's Kotlin/Native XCFramework, JVM parity tests, and simulator fixture replay. The iOS compiler requires the host directory name `nyora-shared-datadriven`.

Run the platform jobs on their GitHub runners, using JDK 17, Android SDK 36 for Android, and Xcode with an arm64 simulator for iOS.

```sh
node nyora-engine/bin/nyora-engine.mjs mobile build android --host "$PWD/nyora-shared-datadriven" --out "$RUNNER_TEMP/android-sdk"
node nyora-engine/bin/nyora-engine.mjs mobile build ios --host "$PWD/nyora-shared-datadriven" --out "$RUNNER_TEMP/ios-sdk" --jdk "$JAVA_HOME"
node nyora-engine/bin/nyora-engine.mjs mobile package \
  --android "$RUNNER_TEMP/android-sdk/nyora-engine.aar" \
  --ios "$RUNNER_TEMP/ios-sdk/NyoraEngine.xcframework.zip" \
  --base-url "https://github.com/OWNER/REPO/releases/download/$TAG/" --out release
node nyora-engine/bin/nyora-engine.mjs mobile resolve --lock release/engine-sdk.lock.json
```

Both platform files require their adjacent build receipts. The packager checks matching provenance and content checksums. The resulting release contains the manifest, both native artifacts, and a portable lock with the manifest URL and SHA-256. CI builds the package, verifies a local installation, and uploads the complete release as `mobile-engine-sdk`. A requested publication creates a draft and makes it public to repository readers after both assets and metadata upload. Existing release assets must match to resume publication.

Apps commit the emitted `engine-sdk.lock.json` and run `mobile resolve` against that lock before Expo prebuild. A local build of the SDK can use a `file://` base URL for integration checks. Reading private GitHub release assets requires a token with repository contents read access through `GH_TOKEN` or `GITHUB_TOKEN`; public releases use unauthenticated HTTPS. Resolution requires Node 22 and Python 3. The installer validates artifact sizes, hashes, archive boundaries, and both XCFramework slices, writes a Maven AAR/POM for Gradle, and switches the `vendor` symlink after staging both platforms. Old installation directories under `.vendor-releases` may be removed when no native build uses them.

On the default branch, `watch-mobile-sdk.yml` checks source main and the shared engine host's `feat/desktop-parity` twice per hour. It dispatches a build when the release for those revisions and the last compiler change is missing. `sources-updated` repository dispatch also starts the pipeline. The existing `HELPER_DEPLOY_KEY` must grant read access to the private shared host. Publication needs repository contents write access. Manual branch validation uses `engine-release.yml` with `sdk_only=true` and `publish_sdk=false`. The `mobile-sdk` reusable workflow outputs the immutable tag and manifest digest for the app build stage.

### Expo integration

Install the workspace package `@nyora/engine`, include `@nyora/engine` in the Expo config plugins list, resolve the lock, and generate the native projects. The package autolinks `NyoraMobileEngine`, registers the resolved local Maven repository and Java desugaring dependencies, and links the XCFramework and build metadata through CocoaPods.

```ts
import { engine } from '@nyora/engine';
const { entries: sources } = await engine.catalogue();
const id = sources[0].id;
const { entries: titles } = await engine.popular(id);
if (titles[0]?.url) {
  const { chapters } = await engine.details(id, titles[0].url);
  if (chapters[0]?.url) {
    const { pages } = await engine.pages(id, chapters[0].url, chapters[0].branch);
    if (pages.length) await engine.downloadImage(id, pages[0].url, pages[0].headers);
  }
}
```

The dispatcher uses canonical `data:...` source IDs. `latest(id,page)`, `popular(id,page)`, and `search(id,query,page)` return `{entries,hasNextPage}` with one-based page numbers. `details` returns `{manga,chapters}`, `pages` returns `{pages}`, and `imageHeaders` returns `{headers}`. The raw `request(path, params)` accepts the same read routes and deserializes their JSON. `metadata()` returns the bundled release manifest. Unavailable native builds reject with `EngineError.code === 'ENGINE_UNAVAILABLE'`. Source, network, and dispatcher failures that reach the bridge reject with `ENGINE_REQUEST_FAILED`.

`downloadImage(id,url,pageHeaders?)` fetches bytes with the native source session and returns a private cache file URI. Pass the page's headers when present. Save a copy in application-controlled storage for offline reading and remove transient files when no longer displayed. `verifySource(id)` opens a visible native browser for user verification. Done saves the browser session and user agent for subsequent source requests and images. Four concurrent engine work slots bound native parsing and image downloads on each platform.
