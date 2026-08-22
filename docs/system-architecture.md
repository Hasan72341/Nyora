# Nyora Portable Data Backup — System Architecture

## Architecture decision

Nyora uses a contract-first archive with native persistence adapters. The
checked-in Kotlin schema, golden fixture, identity vectors, and reference codec
define `.nyorabk` v1. Android consumes the contract natively with Room;
iOS/iPadOS consumes it natively with Swift and Core Data; Linux, Windows, and
macOS use the shared Kotlin/SQLDelight helper through byte-safe platform
bridges.

Backup and Nyora Cloud use the same canonical entity and source identities, but
they remain separate transports. Local backup and restore require no server
account or network connection, and archives never contain cloud credentials or
cursors.

```mermaid
flowchart TB
    subgraph Contract[Nyora portable contract]
        Schema[Manifest schema + DTO field contract]
        Fixture[Golden .nyorabk + identity vectors]
        Semantics[Validation + merge/replace semantics]
    end

    subgraph AppleMobile[iOS / iPadOS]
        SwiftUI[Native file and preview UI]
        SwiftCodec[Swift ZIPFoundation + CryptoKit codec]
        CoreData[Core Data adapter + durable ledger]
    end

    subgraph Android[Android]
        AndroidUI[Native backup UI and services]
        AndroidCodec[Native Kotlin codec]
        Room[Room adapter + durable ledger]
    end

    subgraph Desktop[macOS / Windows / Linux]
        NativeUI[SwiftUI or Compose UI]
        ByteBridge[Raw Data / ByteArray bridge]
        Helper[Loopback shared Kotlin helper]
        SQLDelight[SQLDelight adapter + durable ledger]
    end

    Contract --> SwiftCodec
    Contract --> AndroidCodec
    Contract --> Helper
    SwiftUI --> SwiftCodec --> CoreData
    AndroidUI --> AndroidCodec --> Room
    NativeUI --> ByteBridge --> Helper --> SQLDelight

    CoreData -. canonical entities .-> Sync[Nyora Cloud sync coordinator]
    Room -. canonical entities .-> Sync
    SQLDelight -. canonical entities .-> Sync
```

## Component responsibilities

### Contract and codec

- Defines the exact ten ZIP entries, v1 field names, canonical encoding, MIME
  type, and `.nyorabk` extension.
- Generates deterministic archives and validates untrusted bytes before exposing
  a snapshot.
- Enforces bounded compressed/uncompressed sizes, record limits, compression
  ratio, safe flat entry names, strict UTF-8 and NDJSON framing, and manifest
  hashes/counts/lengths.
- Validates canonical IDs and all cross-record references.
- Never reads or writes application persistence.

The authoritative reference is the shared revision used by the platform
adapters, with the detailed contract summarized in
[the data model](data-model.md).

### Projector

- Reads the native database/bookmark state into canonical portable DTOs.
- Includes only rows owned by `data:*` sources or durable managed identities.
- Counts excluded local/nonportable rows in `omissions` where supported.
- Does not mutate state during preview/plan.

### Durable repository

- Owns the latest validated archive bytes, materialization baseline, and
  collision-safe identity mappings.
- Reconciles fresh structural projections only during export or at the apply
  transaction boundary.
- Preserves imported fields not represented by a local table and tombstones for
  rows physically retained to protect excluded children.
- Returns stable bytes when no structural local change occurred.

### Planner and reconciler

- Merge uses canonical IDs, effective timestamps, tombstones, and lexical
  archive-ID tie-breaking.
- Replace computes an exact portable target while leaving excluded state outside
  its mutation scope.
- Produces immutable per-section counts, unresolved sources, omissions, and
  warnings.
- Has no persistence or UI side effects.

### Materializer

- Resolves portable IDs through persistent collision-safe mappings.
- Writes only canonical portable rows and managed portable relationships.
- Avoids global deletes, title/hash sentinels, and delete/reinsert operations
  that could cascade into excluded rows.
- Stages any external bookmark publication until the database save succeeds.

### Sync barrier

- Serializes restore against every cloud push, pull, and reconciliation entry
  point.
- Holds through the database commit and publication boundary.
- Schedules exactly one reconciliation after success and none after rollback.

### Platform session and UI

- Buffers raw bytes once and retains them across preview, mode changes, and
  apply.
- Uses generation tokens or serialized operations so stale asynchronous results
  cannot overwrite current state.
- Owns file selection/saving, mode confirmation, progress, and result
  presentation only.
- Does not parse or transform archive text itself.

## Restore sequence

```mermaid
sequenceDiagram
    actor User
    participant UI as Platform UI/session
    participant Codec as v1 codec
    participant Repo as Backup repository
    participant DB as Native persistence
    participant Sync as Sync barrier

    User->>UI: Select .nyorabk
    UI->>UI: Buffer exact bytes once
    UI->>Codec: Decode and validate
    Codec-->>UI: Validated snapshot
    UI->>Repo: Plan(snapshot, merge|replace)
    Repo->>DB: Pure live projection
    Repo-->>UI: Immutable summary
    User->>UI: Confirm apply
    UI->>Repo: Apply(same bytes, mode)
    Repo->>Sync: Enter exclusive barrier
    Repo->>DB: Begin transaction / background context
    Repo->>DB: Re-project, reconcile, plan, materialize
    Repo->>DB: Persist ledger + baseline + maps
    alt Commit succeeds
        DB-->>Repo: Commit
        Repo->>Repo: Publish staged non-DB state and reload
        Repo->>Sync: Exit and reconcile once
        Repo-->>UI: Applied counts
    else Any write fails
        DB-->>Repo: Rollback
        Repo->>Sync: Exit without reconcile
        Repo-->>UI: Apply error
    end
```

## Desktop transport boundary

The shared helper exposes:

<!-- markdownlint-disable MD013 -->

| Endpoint                                  | Body/response                            | Purpose                                 |
| ----------------------------------------- | ---------------------------------------- | --------------------------------------- |
| `GET /backup/export`                      | Raw `application/vnd.nyora.backup` bytes | Create backup                           |
| `POST /backup/plan?mode=merge\|replace`   | Raw archive bytes → JSON summary         | Validate and preview                    |
| `POST /backup/import?mode=merge\|replace` | Raw archive bytes → JSON result          | Validate, re-plan, and atomically apply |

<!-- markdownlint-enable MD013 -->

Linux and Windows use explicit `getBytes`/`postBytes`; macOS preserves Swift
`Data`. Existing JSON bridge calls remain separate. The helper binds locally as
part of the desktop app architecture; the archive is not routed through Nyora
Cloud.

## Persistence adapters

<!-- markdownlint-disable MD013 -->

| Platform   | Codec/contract implementation                           | Persistence boundary                                                                       | User-facing bridge                          |
| ---------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------- |
| Android    | Native Kotlin v1 codec                                  | One Room `withTransaction`, durable ledger/baseline/map tables                             | Android file/service flows using raw bytes  |
| iOS/iPadOS | Native Swift v1 codec using ZIPFoundation and CryptoKit | One background Core Data save with durable state/map entities; staged bookmark publication | SwiftUI/UIKit file flow using raw `Data`    |
| macOS      | Shared Kotlin reference codec in helper                 | SQLDelight transaction in shared helper                                                    | Native SwiftUI bridge preserving raw `Data` |
| Windows    | Shared Kotlin reference codec in helper                 | SQLDelight transaction in shared helper                                                    | Compose bridge preserving `ByteArray`       |
| Linux      | Shared Kotlin reference codec in helper                 | SQLDelight transaction in shared helper                                                    | Compose bridge preserving `ByteArray`       |

<!-- markdownlint-enable MD013 -->

## Legacy removal boundary

Active clients advertise and accept `.nyorabk` only. `.tachibk`, `.aib`,
`.bk.zip`, retired JSON/plist backups, Mihon protobuf/gzip DTOs, resolver
queues/routes, numeric extension bridges, and compatibility UI are removed
rather than translated at import time.

A bounded local database migration may recognize retired source aliases solely
to rewrite resolvable rows to `data:*` and canonical SHA IDs, repoint dependent
relationships, and purge unresolved placeholders. Legacy aliases are not valid
wire data and are not allowed in new source or sync writes.

## Failure and security boundaries

- Untrusted archives are fully validated before planning or writes.
- ZIP traversal, absolute/backslash paths, duplicate entries,
  directories/symlinks, encrypted entries, ZIP64/multidisk constructs outside
  supported bounds, bombs, malformed UTF-8, trailing NDJSON garbage, and broken
  record graphs fail closed.
- Cancellation before apply is immediate. Cancellation during apply returns only
  after rollback.
- Logs may contain archive ID, schema version, phase, section, and counts. They
  must not contain notes, preference values, file contents, cookies, or
  credentials.
- The picker extension is convenience, not trust; content validation is
  authoritative.
- Imported `data:*` sources can remain unresolved without a network call.
  Restore remains offline-capable.

## Verification status and known constraints

<!-- markdownlint-disable MD013 -->

| Layer/platform   | Verified evidence                                                                                                                                                                  | Known environment constraint                                                                                                                        |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared reference | Focused codec/repository/transaction tests and complete JVM suite green; deterministic golden fixture                                                                              | Cold compilation may require the recorded larger Kotlin heap                                                                                        |
| Linux            | 33 tests green; pinned shared build and host uber-JAR packaging green                                                                                                              | Native Linux installer packaging was not run on the macOS host                                                                                      |
| Windows          | 35 tests green; pinned shared build and host uber-JAR packaging green                                                                                                              | Native Windows installer packaging was not run on the macOS host                                                                                    |
| macOS            | 15 focused Swift tests and isolated build green; restore concurrency review clean                                                                                                  | An unrelated existing `WelcomeView` type-check timeout blocks the unmodified full Swift package gate                                                |
| Android          | 46 focused host tests, Android-test compilation, Room code generation, and debug assembly green                                                                                    | Real Room instrumentation requires a working attached emulator/device; baseline lint and date-sensitive version-test failures remain unrelated      |
| iOS/iPadOS       | Native codec, validation, planner/reconciler, Core Data repository/model/projector/materializer, sync barrier, file type, and generic-device build-for-testing compile/link checks | The scheme exposes only a placeholder simulator destination because the vendor engine lacks a simulator slice; device and Designed-for-iOS-on-Mac execution require signing/provisioning |

<!-- markdownlint-enable MD013 -->

These constraints limit runtime evidence on the current host; they do not relax
contract or acceptance requirements. Device/OS-native tests should be run in
release CI or on suitable hardware.

## Evolution rules

- Version 1 readers accept the exact required entry set and schema only.
- A future incompatible contract uses a new major schema version and new golden
  fixtures.
- Unknown future sections may be ignored only when a future manifest version
  explicitly marks them optional; every v1 section has `optional: false`.
- Backup transport can evolve independently from Nyora Cloud, but canonical
  identities and entity semantics must remain aligned.

## Related documents

- [Product requirements](product-requirements.md)
- [Entity relationship model](data-model.md)
- [User flows](user-flows.md)
- [UI/UX guidelines](ui-ux-guidelines.md)
- [AI implementation rules](../rules.md)
- [Implementation plan](superpowers/plans/2026-08-21-unified-nyora-backup.md)
