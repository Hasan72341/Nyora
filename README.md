# Nyora

**Nyora** is an open-source, cross-platform manga reader: one shared scraping &
sync engine behind native apps on every major platform, plus SDKs and tooling.

This repository is the **index** of all Nyora repositories — start here.

## Repositories

### Core engine
- **[nyora-shared](https://github.com/Hasan72341/nyora-shared)** — The shared Kotlin engine: manga-source parser runtime, local SQLDelight database, embedded REST server, and Supabase cloud-sync. Consumed by the desktop apps as a git submodule.

### Desktop apps
- **[nyora-mac](https://github.com/Hasan72341/nyora-mac)** — macOS desktop app (Kotlin Multiplatform over the shared engine).
- **[nyora-linux](https://github.com/Hasan72341/nyora-linux)** — Linux desktop app (Compose Multiplatform; `.deb` / `.rpm` / AppImage).
- **[nyora-windows](https://github.com/Hasan72341/nyora-windows)** — Windows desktop app (Compose Multiplatform; x64 + ARM64).

### Mobile apps
- **[nyora-android](https://github.com/Hasan72341/nyora-android)** — Android app.
- **[nyora-ios](https://github.com/Hasan72341/nyora-ios)** — iOS app (native Swift).

### Web
- **[nyora-web](https://github.com/Hasan72341/nyora-web)** — Browser SPA running the parser stack client-side.

### Content / parsers
- **[nyora-ota-parsers](https://github.com/Hasan72341/nyora-ota-parsers)** — JavaScript manga-source parser bundle, delivered over-the-air (GitHub Pages).

### SDKs & tooling
- **[nyora-js](https://github.com/Hasan72341/nyora-js)** — Node.js / TypeScript SDK, CLI & TUI.
- **[nyora-python](https://github.com/Hasan72341/nyora-python)** — Python SDK, CLI & TUI.
- **[homebrew-nyora](https://github.com/Hasan72341/homebrew-nyora)** — Homebrew tap for installing Nyora.

### Site
- **[nyora-site](https://github.com/Hasan72341/nyora-site)** — Marketing + documentation site (Astro). *(private)*

---

*12 repositories in the Nyora project.*
