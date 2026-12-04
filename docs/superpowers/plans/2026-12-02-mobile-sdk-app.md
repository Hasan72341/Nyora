# Nyora Mobile SDK and App Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development to implement these tasks sequentially, with task review and an overall review. User already approved the architecture and ordered SDK before app.

**Goal:** Deliver a compiler-backed native engine SDK followed by a unified React Native Android/iOS client with automatic dependency integration.

**Architecture:** Extend the existing compiler in this repository. A versioned SDK contains the canonical Android engine/request host and existing Kotlin/Native framework with provenance and verified installation. One Expo native module presents an identical source API to the new nyora-mobile client.

**Tech Stack:** Node ESM, Kotlin/JVM, Kotlin/Native, Gradle, Swift, Expo/React Native/TypeScript, GitHub Actions.

## Global Constraints

- SDK first, then app; use Kotlin/Native on iOS, never the obsolete Graal bridge.
- Shared source definitions, engine/runtime implementations, catalogue/blocked/patch data and app locks must describe the same immutable release.
- Never copy individual source parsers or silently fall back to the hosted helper in the mobile content path.
- Preserve existing apps, dirty checkouts, profiles, data identities and sync/backup contracts; new work lives in /Users/hasanraza/.codex/worktrees/2997/Nyora on codex/nyora-mobile-sdk.
- Builds, typechecks and test suites run on GitHub runners; use personal cloud-run through inf, not local heavy checks.
- No credentials/production data in cloud-run jobs. Do not print secrets or publish/merge production changes without a concrete reviewable result.
- Native runtime success requires actual Android/iOS build and smoke evidence; report any missing evidence explicitly.

### Task 1: Compiler-backed mobile SDK and release integration

**Files:** Extend nyora-engine/bin, lib, tests and README; create native SDK build glue under nyora-engine/mobile and the @nyora/engine module under packages/nyora-engine; extend .github/workflows with mobile SDK publishing/checks. Reference current shared host at ../engine-reference and Android at ../android-reference; do not mutate these reference checkouts.

**Interfaces:** Produce an SDK release manifest with schema/API versions, exact source/host/compiler commits, catalogue/blocked/patch SHA-256s, Android/iOS artifacts and checksums, transitive Android dependency declarations and runtime requirements. Provide a deterministic build/package CLI and a resolver CLI that installs a selected manifest into packages/nyora-engine/vendor using verified staged files. Expose TypeScript engine.catalogue(), popular(), latest(), search(), details(), pages(), imageHeaders(), metadata() and a low-level request(path, params); all responses/errors must agree on both platforms. Native modules must resolve bundled source sessions/images without helper proxy assumptions.

- [x] Write focused Node tests using real temporary artifact archives/manifests for missing/mixed revisions, tampering, incomplete releases and preservation of the current installation on failure. Run them through cloud-run and capture expected RED output.
- [x] Implement manifest/package/resolver modules and CLI, plus an Android library build using canonical pinned sources and shared dispatcher. Reuse current Kotlin/Native XCFramework. Include all Android dependencies and durable source networking/session implementation, no stub filters advertised as supported.
- [x] Implement the Expo native module (Kotlin/Swift/TypeScript), automatic project configuration and provenance checks. Match source response fields against existing EngineDto types. Reuse existing platform session logic only after auditing dependencies.
- [x] Extend compiler workflow to assemble and publish complete SDKs, using source-change triggers and exact pinned inputs throughout jobs. Preserve current non-mobile targets and prevent partial release promotion.
- [x] Run Node/native/package validation in cloud, record exact commands/results in task report; commit scoped SDK changes. Document required external credentials without fabricating working publication.

### Task 2: Unified Nyora mobile app consuming the SDK

**Files:** Create nyora-mobile/{package.json,lockfile,app.config.*,src,scripts,tests}, root workspace wiring as needed, mobile CI workflow, app README. Reference /Users/hasanraza/Desktop/kotatsu/Nyora/nyora-react-native as reusable experiment, ../web-reference for current visual source and ../android-reference for native behaviour. Keep references unchanged.

**Interfaces:** Consume @nyora/engine from Task 1 only for source content and native session-aware images. Persist canonical source IDs and existing manga sync identities. Bind app's committed SDK lock to the complete release manifest; CLI/bootstrap resolves dependencies before native generation. Core journey: guest onboarding -> sources/search -> details/chapter list -> paged/webtoon reader -> durable resume/offline files; source and engine metadata visible in diagnostics.

- [x] Inventory/reuse useful experiment features and write behaviour tests for canonical source routes, unavailable-engine errors, persistent progress/cache and SDK compatibility. Run focused RED checks in cloud.
- [x] Build shared app screens with current flat rose theme and web mobile layout; wire content through SDK, remove copied parser and helper-image assumptions. Keep feature labels truthful and preserve portable contracts.
- [x] Add repeatable Expo generation/build scripts and dependency lock. Add CI for typechecks, behaviour tests, Android/iOS builds and source-reading smoke tests. An SDK release updates the app lock and triggers both builds; publication is gated on both platforms.
- [x] Run appropriate cloud checks and obtain native build evidence; fix concrete failures. Record runtime gaps rather than claiming unsupported success.
- [x] Commit app changes and docs, perform task review and whole-branch review, then report SDK/app state with exact verification and remaining distribution constraints.

Verification evidence: [native SDK and app acceptance](../nyora-mobile-verification-2026-12-02.md). Signing, default-branch activation and the unified app release are now complete; see [current mobile verification and downloads](../../mobile-web-parity.md). Main run 47311322321 passed both native gates and published the matched Android/iOS artifacts; watcher 47318178269 reconciled to done.
