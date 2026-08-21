# Unified Nyora Backup and Restore Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to execute this plan task-by-task. All production behavior follows strict red-green-refactor TDD.

**Goal:** Replace Mihon and platform-specific backup paths with one versioned `.nyorabk` archive that supports transactional merge and replace on Android, iOS, macOS, Windows, and Linux.

**Architecture:** The checked-in archive schema, canonical identity algorithm, fixtures, and reference Kotlin codec form the contract. Desktop uses the shared JVM implementation, Android maps Room data to the same DTOs, and iOS maps Core Data through a Swift codec validated against the same golden entity payloads. Platform UI transports raw bytes and presents validate/plan/apply results.

**Tech stack:** Kotlin Multiplatform/JVM, kotlinx.serialization JSON, Java ZIP/SHA-256, SQLDelight, Android Room, Swift Codable/CryptoKit/ZIPFoundation/Core Data, Compose Desktop, SwiftUI.

## Global constraints

- Preserve all pre-existing uncommitted changes in the root and nested repositories.
- Work on the existing `feature/wip-2026-08-08` branch and commit only task-owned paths.
- `.nyorabk` schema version 1 is Nyora-owned and accepts no Mihon or retired backup format.
- `data:<catalogue-id>` is the only portable remote-source identity.
- Portable manga and chapter IDs are lower-case SHA-256 hex over the design-specified NUL-delimited inputs.
- Downloads, local media, secrets, credentials, cookies, caches, logs, sync sessions, and device-only settings are excluded.
- Restore is validate, plan, then atomic apply. Merge is default; replace is explicit.
- No new production code may be written before a focused test is observed failing for the intended missing behavior.
- Do not push, publish, deploy, merge to main, or change application versions.

---

### Task 1: Shared archive contract and reference codec

**Repository:** `nyora-shared-datadriven`

**Files:**
- Add: `src/commonMain/kotlin/com/nyora/hasan72341/shared/backup/NyoraBackup.kt`
- Add: `src/commonMain/kotlin/com/nyora/hasan72341/shared/backup/NyoraBackupIdentity.kt`
- Add: `src/jvmMain/kotlin/com/nyora/hasan72341/shared/backup/NyoraBackupCodec.kt`
- Add: `src/commonMain/resources/backup/v1/manifest.schema.json`
- Add: `src/commonMain/resources/backup/v1/README.md`
- Add: `src/jvmTest/kotlin/com/nyora/hasan72341/shared/backup/NyoraBackupIdentityTest.kt`
- Add: `src/jvmTest/kotlin/com/nyora/hasan72341/shared/backup/NyoraBackupCodecTest.kt`
- Add: `src/jvmTest/resources/backup/v1/golden-minimal.nyorabk`
- Modify: `build.gradle.kts`

**Interfaces:**
- Produces deterministic version-1 archive bytes and validated canonical snapshots.
- Exposes `NyoraBackupCodec.encode(snapshot)` and `decode(bytes)` plus a streaming/path-safe implementation.
- Rejects non-`data:*` remote identities, duplicate/unsafe entries, unsupported versions, checksum/count/length mismatches, invalid references, and bounded-size violations.

- [ ] Write literal identity vectors and watch them fail because the identity implementation does not exist.
- [ ] Implement the SHA-256 canonical identity API and make the vectors pass.
- [ ] Write codec round-trip, golden fixture, checksum corruption, traversal, duplicate-entry, unsupported-version, invalid-identity, missing-reference, and size-limit tests; observe the intended failures.
- [ ] Implement versioned DTOs, deterministic section serializers, manifest checksums, bounded ZIP decode, validation errors, and golden fixture generation.
- [ ] Run focused tests and the complete shared JVM suite.

### Task 2: Shared desktop adapter, transactional restore, and Mihon removal

**Repository:** `nyora-shared-datadriven`

**Files:**
- Add: `src/jvmMain/kotlin/com/nyora/hasan72341/shared/backup/NyoraBackupExporter.kt`
- Add: `src/jvmMain/kotlin/com/nyora/hasan72341/shared/backup/NyoraBackupImporter.kt`
- Add: `src/jvmMain/kotlin/com/nyora/hasan72341/shared/backup/NyoraRestorePlan.kt`
- Add/modify repository transaction APIs under `src/commonMain/.../repository/` and `src/jvmMain/.../repository/`
- Modify: `src/jvmMain/kotlin/com/nyora/hasan72341/shared/proxy/NyoraRestServer.kt`
- Modify: `src/commonMain/kotlin/com/nyora/hasan72341/shared/model/MangaSource.kt`
- Modify: `src/commonMain/kotlin/com/nyora/hasan72341/shared/model/MangaSourceRefCodec.kt`
- Delete: shared `backup/Mihon*`, `NyoraMemo.kt`, `TrackerCodec.kt`, `ResolveQueue.kt`, `LibraryResolver.kt`, `mihon-source-bridge.json`, source-bridge tool, and Mihon backup tests
- Add: `src/jvmTest/kotlin/com/nyora/hasan72341/shared/backup/NyoraBackupAdapterTest.kt`
- Add: `src/jvmTest/kotlin/com/nyora/hasan72341/shared/backup/NyoraRestoreTransactionTest.kt`
- Modify/add REST endpoint tests

**Interfaces:**
- `GET /backup/export` returns raw `.nyorabk` bytes with the correct content type and filename.
- `POST /backup/plan?mode=merge|replace` validates and returns a non-mutating plan summary.
- `POST /backup/import?mode=merge|replace` validates, plans, and atomically applies.
- Mihon resolve endpoints and all Mihon source variants are absent.

- [ ] Write failing adapter tests for exported portable sections and canonical source/entity IDs.
- [ ] Write failing merge/replace tests covering newest-write-wins, tombstones, reread checkpoints, stable category IDs, and unresolved valid `data:*` sources.
- [ ] Write a failure-injection test proving every portable table rolls back together and cloud sync remains paused until commit.
- [ ] Implement export, planning, merge/replace application, repository transaction/checkpoint support, and one post-commit reconciliation.
- [ ] Write failing endpoint tests for binary headers, preview behavior, mode validation, and absence of resolver routes.
- [ ] Replace REST Mihon handlers with Nyora handlers and remove the entire Mihon subsystem, protobuf dependency, resources, and source-model variants.
- [ ] Add a one-time cleanup that deletes unresolved Mihon placeholders/queue state while retaining canonical rows.
- [ ] Run shared focused tests, full JVM tests, and `assemble`.

### Task 3: Linux and Windows binary backup integration

**Repositories:** `nyora-linux`, `nyora-windows`

**Files:**
- Modify both `desktopApp/.../bridge/NyoraHttpClient.kt`
- Modify both `desktopApp/.../AppState.kt`
- Modify both `desktopApp/.../ui/screen/BackupScreen.kt`
- Modify both `desktopApp/.../bridge/ExtraDTOs.kt`
- Add/modify focused desktop tests for binary transport and restore modes
- Update both `nyora-shared` gitlinks to the Task 2 shared commit

**Interfaces:**
- HTTP client has explicit `getBytes`/`postBytes` APIs and never round-trips archive data through `String`.
- File pickers use `.nyorabk`; UI validates/previews, offers merge and replace, and displays applied counts.

- [ ] Write focused tests that fail because binary response/request bodies are decoded as text.
- [ ] Implement raw byte transport and update export/import flows without changing JSON APIs.
- [ ] Write failing view-model/state tests for `.nyorabk`, merge default, explicit replace, and preview-before-apply.
- [ ] Implement the state/UI contract symmetrically on Linux and Windows.
- [ ] Run both desktop test suites and compile/package tasks appropriate to the host.

### Task 4: macOS binary backup integration

**Repository:** `nyora-mac`

**Files:**
- Modify: `macApp/Nyora/NyoraApp/Bridge/NyoraHelperBridge.swift`
- Modify: `macApp/Nyora/NyoraApp/Bridge/HelperDTOs.swift`
- Modify backup UI/state in `macApp/Nyora/NyoraApp/Views/PlaceholderViews.swift` and `ViewModels/AppState.swift`
- Add/modify macOS bridge and state tests
- Update `nyora-shared` gitlink to the Task 2 shared commit

**Interfaces:**
- Preserve raw `Data` transport.
- DTOs exactly match plan/apply server responses.
- File picker and save panel use `.nyorabk`, merge is default, and replace requires confirmation.

- [ ] Write failing bridge tests for response DTO parity and `.nyorabk` content disposition.
- [ ] Correct DTOs and bridge plan/apply methods.
- [ ] Write failing UI/state tests for preview, merge, replace, and no success on decode/apply failure.
- [ ] Implement the native flow and run focused Swift tests plus an unsigned macOS build.

### Task 5: Android Nyora-native archive and canonical identity

**Repository:** `nyora-android`

**Files:**
- Replace/extend `app/src/main/kotlin/com/nyora/hasan72341/backups/` with version-1 DTO, codec, validator, plan, and Room adapter code
- Modify: `core/model/MangaSource.kt` and relevant data-driven source identity mapping
- Modify backup services/view models/dialogs and Android backup agent extension/MIME handling
- Add golden archive under `app/src/test/resources/backup/v1/`
- Add JVM unit tests under `app/src/test/kotlin/.../backups/`
- Retire Android `.bk.zip` import/export and related legacy fixture assumptions

**Interfaces:**
- Android emits and accepts the same version-1 entities and identity vectors as shared.
- Room restore uses one `withTransaction` boundary for all portable sections.
- Android backup agent, periodic backup, Telegram upload, and manual file flows use `.nyorabk`.

- [ ] Write failing canonical identity and golden entity/manifest tests using literal vectors from Task 1.
- [ ] Implement Android DTO/codec parity and safe ZIP validation.
- [ ] Write failing Room adapter tests for complete export, merge/replace, rollback, category UUID mapping, and newest checkpoint behavior.
- [ ] Implement the adapter and transaction boundary.
- [ ] Write failing service/UI tests for new extension/MIME type and rejection of retired ZIP/Tachibk inputs.
- [ ] Switch every Android backup producer/consumer to `.nyorabk` and canonical `data:*` source references.
- [ ] Run focused unit tests, full JVM unit tests, lint/compile, and available instrumentation-compatible checks.

### Task 6: iOS Nyora-native archive, transactional Core Data restore, and Mihon removal

**Repository:** `nyora-ios`

**Files:**
- Add: `Shared/Data/Backup/Nyora/NyoraBackupModels.swift`
- Add: `Shared/Data/Backup/Nyora/NyoraBackupIdentity.swift`
- Add: `Shared/Data/Backup/Nyora/NyoraBackupCodec.swift`
- Add: `Shared/Data/Backup/Nyora/NyoraRestorePlan.swift`
- Refactor: `Shared/Data/Backup/BackupManager.swift` and backup models/adapters
- Modify backup SwiftUI views, `AppDelegate.swift`, `Info.plist`, localization, and Xcode project membership
- Delete: `Shared/Data/Backup/Mihon/` and `AidokuTests/MihonBackupTests.swift`
- Add: `AidokuTests/NyoraBackupIdentityTests.swift`
- Add: `AidokuTests/NyoraBackupCodecTests.swift`
- Add: `AidokuTests/NyoraBackupRestoreTests.swift`
- Add shared golden entity/archive fixtures to the test bundle

**Interfaces:**
- Swift identity vectors and JSON entities match Task 1.
- ZIPFoundation transports version-1 entries; CryptoKit verifies SHA-256.
- Core Data restore validates and plans without writes, then applies inside one background-context transaction with sync suppression.
- iOS advertises/imports `.nyorabk` only.

- [ ] Write failing Swift identity and golden entity tests from the literal shared vectors.
- [ ] Implement Swift DTO/identity/codec and make golden tests pass.
- [ ] Write failing corrupt archive, unsupported version, unsafe entry, missing reference, and checksum tests.
- [ ] Implement bounded validation and plan generation.
- [ ] Write failing Core Data merge/replace/rollback tests, including source/category/reference mapping and sync suppression.
- [ ] Refactor restore to one transactional apply path and update create/import/automatic backup flows.
- [ ] Remove all Mihon UI, document types, code, project references, strings, and tests.
- [ ] Run focused backup tests and the full unsigned generic-device build-for-testing gate.

### Task 7: Ecosystem documentation and conformance audit

**Repository:** root `Nyora`

**Files:**
- Add: `docs/PRD.md`
- Add: `docs/ERD.md`
- Add: `docs/USER_FLOWS.md`
- Add: `docs/SYSTEM_ARCHITECTURE.md`
- Add: `docs/UI_UX_GUIDELINES.md`
- Add: `rules.md`
- Update root submodule/gitlink references for completed platform commits

**Interfaces:**
- Documents describe the full Nyora ecosystem and link the unified backup design as a detailed slice.
- Mermaid diagrams cover canonical entities, platform/service boundaries, and create/merge/replace workflows.
- `rules.md` gives coding agents project-specific repository, identity, backup, persistence, security, TDD, and verification constraints.

- [ ] Write the six documents from verified repository architecture and implementation contracts.
- [ ] Audit terminology, paths, platform list, and cross-document links.
- [ ] Run repository-wide searches proving active backup code contains no `.tachibk`, Mihon backup DTO/bridge/resolver, or retired picker extensions.
- [ ] Compare shared, Android, and Swift identity vectors and golden fixtures.
- [ ] Run all feasible platform tests/builds fresh and record any host-limited gates precisely.
- [ ] Request a whole-branch review and address every Critical/Important finding.
