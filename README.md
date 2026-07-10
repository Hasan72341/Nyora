# Nyora

**Nyora** is one free, ad-free, open-source (Apache-2.0) manga / manhwa / manhua
reader across every major platform, with one synced library everywhere. Built on
the open-source **Kotatsu** parser engine (~960 sources, 363 live health-checked
working), with offline downloads and whole-page AI translation in the native apps.

**v2 = cloud-only client + Nyora Cloud Sync** — a self-hosted **FastAPI "Nyora Cloud"**
backend ([stream.hasanraza.tech](https://stream.hasanraza.tech)) with **email + password**
accounts (OAuth2 + JWT).

Platforms: **Android** (2.1.6) · **iOS / iPadOS** (2.1.0) · **macOS / Windows / Linux**
(2.0.6) · **Web**, plus **Python & JS SDKs** (both 2.0.3).
Marketing site: [nyora.pages.dev](https://nyora.pages.dev)

This repository is the **index** of all Nyora repositories — start here.

## Repositories

### Core engine
- **[nyora-shared](https://github.com/Hasan72341/nyora-shared)** — The shared Kotlin engine: manga-source parser runtime, local SQLDelight database, embedded REST server, and Nyora Cloud sync (self-hosted FastAPI backend, email + password / OAuth2 + JWT). Consumed by the desktop apps as a git submodule.

### Desktop apps *(2.0.6)*
- **[nyora-mac](https://github.com/Hasan72341/nyora-mac)** — macOS desktop app (Kotlin Multiplatform over the shared engine).
- **[nyora-linux](https://github.com/Hasan72341/nyora-linux)** — Linux desktop app (Compose Multiplatform; `.deb` / `.rpm` / AppImage).
- **[nyora-windows](https://github.com/Hasan72341/nyora-windows)** — Windows desktop app (Compose Multiplatform; x64 + ARM64).

### Mobile apps
- **[nyora-android](https://github.com/Hasan72341/nyora-android)** — Android app *(2.1.6)*.
- **[nyora-ios](https://github.com/Hasan72341/nyora-ios)** — iOS / iPadOS app, native Swift *(2.1.0)*.

### Web
- **[nyora-web](https://github.com/Hasan72341/nyora-web)** — Browser SPA running the parser stack client-side.

### Content / parsers
- **[nyora-ota-parsers](https://github.com/Hasan72341/nyora-ota-parsers)** — *Discontinued in v2.* Legacy JavaScript parser bundle from v1. v2 parses through the open-source Kotatsu engine — a hosted helper ([api.hasanraza.tech](https://api.hasanraza.tech)) for web / iOS / SDKs, and a local helper on desktop.

### SDKs & tooling
- **[nyora-js](https://github.com/Hasan72341/nyora-js)** — Node.js / TypeScript SDK, CLI & TUI.
- **[nyora-python](https://github.com/Hasan72341/nyora-python)** — Python SDK, CLI & TUI.
- **[homebrew-nyora](https://github.com/Hasan72341/homebrew-nyora)** — Homebrew tap for installing Nyora.

### Site
- **[nyora-site](https://github.com/Hasan72341/nyora-site)** — Marketing + documentation site (Astro). *(private)*

---

*12 repositories in the Nyora project.*
