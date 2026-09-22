# Nyora

**Nyora** is one free, ad-free, open-source (Apache-2.0) manga / manhwa / manhua
reader across every major platform, with one synced library everywhere. Built on
the open-source **Kotatsu** parser engine (~960 sources, **363 live health-checked
working**), with offline downloads and whole-page AI translation in the native apps.

**v2 = cloud-only client + Nyora Cloud Sync** — a self-hosted **FastAPI "Nyora Cloud"**
backend ([stream.hasanraza.tech](https://stream.hasanraza.tech)) with **email + password**
accounts (OAuth2 + JWT). Parsing runs on the Kotatsu engine — a hosted helper
([api.hasanraza.tech](https://api.hasanraza.tech)) for web / iOS / SDKs, and a **local**
helper on desktop.

Platforms: **Android** (2.1.6) · **iOS / iPadOS** (2.1.0) · **macOS / Windows / Linux**
(2.0.6) · **Web**, plus **Python & JS SDKs** (both 2.0.3).
Marketing site & downloads: **[nyora.pages.dev](https://nyora.pages.dev)**

> This repository is the **index** of every Nyora repository — start here.

---

## 📱 Apps — the reader on every device

| Repo | Platform | What it is |
|---|---|---|
| [**nyora-android**](https://github.com/Hasan72341/nyora-android) | Android 6+ | The Android app (Kotlin). Data-driven source engine (shared with desktop and web), whole-page AI translation, offline downloads, cloud sync, tablet and foldable layouts. |
| [**nyora-ios**](https://github.com/Hasan72341/nyora-ios) | iOS / iPadOS 15+ | Native Swift app; reader UI forked from **Aidoku** (GPLv3), Nyora cloud sources + sync. *(2.1.0)* |
| [**nyora-mac**](https://github.com/Hasan72341/nyora-mac) | macOS 26+ | Native SwiftUI desktop app (Liquid Glass) over the shared engine. *(2.0.6)* |
| [**nyora-linux**](https://github.com/Hasan72341/nyora-linux) | Linux (x86_64/arm64) | Compose Multiplatform desktop app — `.deb` / `.rpm` / portable. *(2.0.6)* |
| [**nyora-windows**](https://github.com/Hasan72341/nyora-windows) | Windows (x64/ARM64) | Compose Multiplatform desktop app + Microsoft Store build. *(2.0.6)* |
| [**nyora-web**](https://github.com/Nyora-Manga/nyora-web) | Any browser | A no-install reader **PWA** — reads through the data-driven Nyora helper; UI + library run in the browser. See the [source audit](docs/source-migration-2026-09-17.md) for rollout status. |

## ⚙️ Engine

| Repo | What it is |
|---|---|
| [**nyora-shared**](https://github.com/Hasan72341/nyora-shared) | The shared **Kotlin engine** behind the desktop apps: Kotatsu parser runtime, SQLDelight store, a loopback REST server, downloads manager, and the Nyora Cloud sync client. Vendored by mac/linux/windows as a git submodule. |

## 🧑‍💻 Developer SDKs — build your own manga reader

| Repo | Install | What it is |
|---|---|---|
| [**nyora-python**](https://github.com/Hasan72341/nyora-python) | `pip install nyora` | The manga-reader **SDK for Python** — 363 working sources across 40 languages through one typed cloud API, plus a CLI and terminal reader. *(2.0.3)* |
| [**nyora-js**](https://github.com/Hasan72341/nyora-js) | `npm i nyora-sdk` | The manga-reader **SDK for JavaScript / TypeScript** — same sources through one typed API, plus a CLI and TUI. *(2.0.3)* |

## 🧩 Use Nyora sources in other readers

| Repo | For | What it is |
|---|---|---|
| [**nyora-mihon**](https://github.com/Hasan72341/nyora-mihon) | Mihon / Tachiyomi | A single **fully-local** extension bundling the kotatsu-parsers engine (~900 sources parse **on-device**). Add its `index.min.json` as an extension repo. |
| [**nyora-mihon-parser**](https://github.com/Hasan72341/nyora-mihon-parser) | Mihon / Tachiyomi | Generator that builds **one thin extension APK per Nyora source**, each proxied to the Nyora helper. |
| [**nyora-mihon-repo**](https://github.com/Hasan72341/nyora-mihon-repo) | Mihon / Tachiyomi | Extension-repo index for the single "Nyora" extension (sources backed by the helper). |
| [**nyora-aidoku**](https://github.com/Hasan72341/nyora-aidoku) | Aidoku | An **Aidoku source list** — Nyora sources as WASM `.aix`, installable in stock Aidoku. |

## 🔐 Sources config & infrastructure

| Repo | What it is |
|---|---|
| [**nyora-windows-parser**](https://github.com/Hasan72341/nyora-windows-parser) | Ed25519-**signed source-repository index** the desktop reader loads its sources from. |
| [**nyora-android-switch**](https://github.com/Hasan72341/nyora-android-switch) | Remote Ed25519-signed **master switch** that toggles the Android app's sources on/off (Store-review-safe gate). |
| [**nyora-ota-parsers**](https://github.com/Hasan72341/nyora-ota-parsers) | ⚠️ **Discontinued (v1).** The old JavaScript OTA parser bundle — replaced by the Kotatsu engine in v2. |

## 🌐 Site & distribution

| Repo | What it is |
|---|---|
| [**nyora-site**](https://github.com/Hasan72341/nyora-site) | Marketing + documentation site (Astro) — [nyora.pages.dev](https://nyora.pages.dev). |
| [**nyora-docker**](https://github.com/Hasan72341/nyora-docker) | Run Nyora **fully locally in Docker** — the web UI + the parser helper in one container (`docker compose up`), no cloud. |
| [**homebrew-nyora**](https://github.com/Hasan72341/homebrew-nyora) | Homebrew tap — `brew tap Hasan72341/nyora && brew install --cask nyora`. |
| [**Nyora**](https://github.com/Hasan72341/Nyora) | 👈 You are here — the project index. |

---

## Get Nyora

- **Download the apps:** [nyora.pages.dev](https://nyora.pages.dev)
- **Web app:** open [nyora.pages.dev](https://nyora.pages.dev) in any browser
- **macOS (Homebrew):** `brew tap Hasan72341/nyora && brew install --cask nyora`
- **Python SDK:** `pip install nyora` · **JS SDK:** `npm i nyora-sdk`
- **In Mihon/Tachiyomi or Aidoku:** add the extension/source repos above

Free, ad-free, open-source. No account needed to read; sign in only to sync your library across devices.

---

*19 repositories in the Nyora project. Built on the open-source [Kotatsu](https://github.com/KotatsuApp/kotatsu-parsers) parser engine; not affiliated with Tachiyomi, Mihon, Kotatsu or Aidoku.*
