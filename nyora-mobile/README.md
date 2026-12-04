# Nyora Mobile

The Expo 58 Android and iOS reader uses the workspace’s `@nyora/engine` native module. Its application ID and bundle identifier are `xyz.nyora.reader.mobile`. The existing Android, iOS and experimental React Native profiles remain separate.

## Build

Use the repository root with Node 22.13+ on the Node 22 line or a supported newer LTS, Python 3, Java 17, Android SDK 37, and Xcode 26.4+ with CocoaPods for iOS. The root npm lock contains both workspaces. Prebuild uses the template inside the exact installed Expo package.

```sh
npm ci
npm run bootstrap -w nyora-mobile
npm test -w nyora-mobile
npm run typecheck -w nyora-mobile
npm run prebuild -w nyora-mobile -- --platform android
npm run prebuild -w nyora-mobile -- --platform ios
```

Run build and verification commands on the configured GitHub runners. The resolver installs both platform artifacts from the committed manifest URL and SHA-256. Private SDK releases require `GH_TOKEN` with repository contents read access. Native project generation requires a successful SDK installation. An Expo Go binary lacks the Nyora native module.

## Reading

Continue as guest to browse the source catalogue, filter by language, show adult sources, or pin sources. Discover uses the selected catalogue’s popular titles. Open a source to browse Popular or Latest and search within it. Verify source opens an interactive source window and retries the selected operation on return. Favourites support custom categories. The reader supports swiping in both directions and a continuous webtoon layout, recent progress, and page bookmarks. Guest data stays in the app’s SQLite database.

Details and images use the installed engine. Covers and page files are local URIs from its session-aware download operation. A visible page loads first, then at most five subsequent pages are warmed using two workers. The shared image scheduler runs at most three network operations and gives visible pages priority. The automatic reading cache evicts old entries over 128 MiB or 900 files. Download explicitly from a chapter row to keep every page in the documents directory. A completed download opens offline after restart. Automatic cache filenames include a digest of each source URL and its page headers. Clearing this cache preserves explicit chapter snapshots. If a downloaded page is damaged, Repair download builds a new complete snapshot before replacing the old one.

The app retains opaque source links and original wire IDs as strings. Portable manga and chapter keys use the source-scoped UTF-8 SHA-256 algorithm. Categories and bookmarks receive stable UUIDs. Local guest mode has no cloud account, backup transfer, tracking or translation controls.

## Continuous integration

`engine-release.yml` calls `mobile-app.yml` directly after a successful mobile SDK build. Both platforms resolve the same manifest digest. An unpublished CI candidate is resolved from the same workflow’s artifact. A publication build uses the immutable release URL. The workflows generate the native projects, build on GitHub, run a guest reading flow through the real engine, and keep the screenshots as Actions artifacts. The flow bookmarks a page, downloads its chapter, restarts and opens the downloaded page. Android also verifies that both emulator networks are disconnected during the restart; iOS checks that the durable chapter snapshot renders. Set the repository variable `NYORA_SMOKE_SOURCE` to a visible canonical source ID if needed. The default is `data:mangadex`. A source outage fails the reading gate.

Android compilation/signing and device verification run on separate runners. The device job verifies a receipt binding the exact APK checksum, embedded SDK digest, app revision and common native build number before installation. With release signing configured, this is the actual release-key-signed APK. A device-job retry can reuse that compiled artifact. The emulator uses a bounded 2 GiB data partition and RAM allocation, with no compiler daemons sharing its runner. iOS simulator verification builds only the active architecture; the published engine XCFramework remains universal. The test driver has a bounded cold-start allowance, and its logs are preserved on failure. Reading assertions remain unchanged.

For distribution, configure `ANDROID_KEYSTORE_B64`, `ANDROID_KEY_ALIAS`, `ANDROID_STORE_PASSWORD`, and `ANDROID_KEY_PASSWORD`. These are the persistent Android upload/release key, not the generated debug key. CI builds both APK and Android App Bundle, replaces generated debug signatures, and verifies the APK and AAB with that key. Upload the AAB through Play App Signing; Google signs the APKs it delivers. See [Android app signing](https://developer.android.com/studio/publish/app-signing).

`distribution.json` selects iOS delivery. The default `sideload` mode packages the tested device app with cryptographic ad hoc signatures and no provisioning profile. The IPA must be re-signed by the sideloading installer for the user's device; it is not an Apple-provisioned direct-install or App Store build. [SideStore documents this re-signing process](https://docs.sidestore.io/docs/faq). This mode needs no Apple account secrets in CI. The optional `apple-adhoc` mode uses `APPLE_P12_B64`, `APPLE_P12_PASSWORD`, and `APPLE_PROFILE_B64` for an Apple Distribution identity and a matching Ad Hoc profile containing registered devices. [Apple's Ad Hoc requirements](https://developer.apple.com/help/account/provisioning-profiles/create-an-ad-hoc-provisioning-profile/) still apply. Changing the committed delivery mode creates new app inputs for the watcher.

Each CI run assigns one increasing time-based build number to both platforms before native generation, including Android's Play version code. Android signing can finish independently of missing Apple profile inputs. Publication still waits for both platform smoke tests and the selected distribution modes. With signing unavailable, the watcher retains successful unsigned native verification until inputs change; supplying the missing inputs resumes publication. Keep signing materials out of cloud-run verification recipes.

After both signed outputs and native smoke tests succeed, the publishing job stages an immutable draft with APK, Play AAB, IPA, the tested SDK lock and SHA-256 receipts. It fast-forwards the default branch with the tested lock and promotes the draft. Repository write access and branch rules allowing that lock commit are required. Retrying a draft uses the original verified build artifacts. The same commit records the paired app release tag in `nyora-mobile/release-receipt.json`. If the SDK already exists but the downstream release is missing or incomplete, the watcher dispatches only the app against that immutable SDK. A later app commit on the target branch requires a fresh build.

### Source HTTP verification

The Expo engine plugin option `allowHttpSources` supports catalogue-provided HTTP image hosts. Android uses system trust anchors. The release workflow inspects the compiled APK resource and iOS app plist with `tests/compiled-network.py`.

On Ubuntu, install the emulator's audio client library with `sudo apt-get install --no-install-recommends libpulse0`. The headless QEMU binary loads `libpulse.so.0` even with audio disabled. Check the host library resolution with `ldd "$ANDROID_HOME/emulator/qemu/linux-x86_64/qemu-system-x86_64" | grep libpulse` before launching the emulator.

For a disposable device smoke build, replace `nyora-mobile/index.js` in the verification checkout with `import './tests/http-image-probe';` and set `EXPO_PUBLIC_NYORA_HTTP_PROBE_URL` before Metro bundles the app. Serve the included icon with `python3 -m http.server 17892 --directory nyora-mobile/assets` on the runner. Use `http://10.0.2.2:17892/icon.png` on the Android emulator. On the iOS simulator map the qualified name `nyora-http-ci.test` to `127.0.0.1` in the runner's hosts file and use `http://nyora-http-ci.test:17892/icon.png`. After installation, run `maestro --device "$DEVICE" test nyora-mobile/tests/http-image.yaml`. Keep the server's HTTP 200 request log and the screenshot. The probe calls the real SDK, requires a file URI and waits for React Native to decode that file. The same disposable build can run the normal guest-reading and offline-restart flows. Production builds use the checked-in app entry.

## Verified mobile baseline

The [2 December 2026 verification report](../docs/superpowers/nyora-mobile-verification-2026-12-02.md) records the matched SDK, both native builds, real-source reading, saved-chapter restart and HTTP image decoding on Android and iOS. The report distinguishes shipping artifacts from disposable test builds and documents the remaining signing and merge steps.


## Source activation by platform

Android contains the Kotlin engines, with no bundled provider catalogue. Open **Sources**, paste a catalogue JSON link, then choose **Activate sources**. For example, the Nyora data repository publishes:

`https://raw.githubusercontent.com/Nyora-Manga/nyora-data-driven/main/catalogue.json`

The same repository must serve `blocked-sources.json` beside it. The app validates both files, caches them atomically and checks the saved link at most once per day on foreground; **Refresh sources** checks immediately. A failed update preserves the last valid copy. **Remove repository** deactivates online sources while preserving the library and downloaded chapters. No source link is prefilled or fetched before activation.

iOS injects the pinned source and blocked-source JSON into the Kotlin/Native framework during its build. Sources are available from that snapshot immediately, and the app has no runtime repository activation or replacement route. Source/engine updates continue through the shared SDK and app pipeline to a new IPA.
