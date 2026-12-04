# Nyora mobile web parity implementation plan

**Goal:** recreate the existing web phone layout and its working feature set in the unified mobile app.
**Architecture:** native ReactNative screens backed by the existing Kotlin SDK and SQLite repository; focused modules for portable data/sync, discovery, download queue/local books, settings/account/tracking, and reader tools. Retain and migrate existing records. Web AI workers are reused only for optional image processing.
**Tech stack:** Expo58, ReactNative0.88, Kotlin/JVM+KotlinNative, SQLite, existing Nyora sync/tracker APIs and web AI workers.

## Global constraints
Hasan72341 only; primary agent executes inline, no sub-agents. Heavy build/typecheck/test suites on GitHub, browsers on inf. Use existing web revision127decc as reference. Preserve dirty original checkout, on-device parsing, existing testIDs/real image-load assertions, offline snapshots and five-asset signed release gates.

## Tasks
- [x] Audit web routes, screens, settings, services and phone layout against current app; capture live web screens and record the design.
- [x] Repository/domain: write failing tests for library selectors, nested/per-title preferences, category edits/removal, update detection, validated backup restore and queue state transitions; implement atomic migrations and portable snapshot/sync mapping.
- [x] Network services: failing auth/refresh/sync contract tests, real AniList discovery, bounded native universal search and secure tracker connections; implement without synthetic data or helper parsing.
- [x] Native source capabilities: add and test Kotlin filter metadata/search constraints, expose through typed generic bridge and compile a paired SDK through existing pipeline.
- [x] Shared UI and navigation: web-sized typography/header/drawer/five tabs, sign-in/create/restore/preferences, rich real discovery/search/source browsing.
- [x] Library/details/collections: real cover layouts, filters/sort/bulk/category controls, update/stat screens, chapter controls, local reader/import and durable queue/export.
- [x] Settings and reader: connected subpages and persistent preferences, complete navigation/zoom/fit/scroll/keepawake and account/tracking/backup consumers.
- [x] Experimental: real web-worker image processing bridge plus model progress/native read-aloud; verify on a real downloaded page and preserve original on failures.
- [x] Verify: GitHub unit/type/native checks, phone screenshot comparison at 320/393 widths, verified simulator app staged headlessly under the user’s later instruction; publish matched signed Android/iOS release through existing gates and update pipeline memory with actual results.

Implement and review each task personally, keep red/green evidence, and update checkboxes only from actual verification. Do not stop at a plan or a visual mockup.

Completed evidence and exact published downloads: [Mobile web parity](../../mobile-web-parity.md). Main native/release run 47311322321 passed; watcher 47318178269 reconciled to done. The exact ARM simulator app is staged under the later headless instruction. Pipeline memory was saved with durable queued acknowledgement.
