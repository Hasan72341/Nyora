# Unified Nyora Backup and Restore Design

**Date:** 2026-08-21  
**Platforms:** Android, iOS, macOS, Windows, Linux  
**Decision:** Contract-first archive with platform persistence adapters

## Goal

Replace every platform-specific and Mihon-derived backup path with one Nyora-owned,
portable archive that can be created on any supported platform and restored on any
other supported platform. Backup and cloud sync must use the same canonical source
and entity identities, while remaining separate transports.

## Product decisions

- Remove Mihon compatibility completely. Nyora neither imports nor exports `.tachibk`.
- Remove Mihon protobuf models, memo bags, source bridges, numeric source identities,
  resolver queues, REST resolver endpoints, document types, UI actions, and tests.
- Back up portable data only. Downloads, local media, caches, secrets, credentials,
  cookies, logs, and device-only presentation settings are excluded.
- Support both merge and replace restore. Merge is the default; replace requires an
  explicit destructive confirmation.
- Use a contract-first implementation. A checked-in schema and golden archives are
  authoritative; platform adapters map native persistence to the contract.

## Archive contract

The user-facing file extension is `.nyorabk`. The file is a standard ZIP archive.
Entry names are stable and lower-case:

```text
manifest.json
sources.json
categories.json
preferences.json
manga.ndjson
chapters.ndjson
library.ndjson
history.ndjson
bookmarks.ndjson
tracking.ndjson
```

Large collections use newline-delimited JSON so implementations can stream records.
Small registries use ordinary JSON. UTF-8 is required. JSON object key order is not a
semantic contract, but golden writers emit deterministic key order and LF newlines.

`manifest.json` contains:

- `format`: exactly `app.nyora.backup`
- `schemaVersion`: positive integer, initially `1`
- `archiveId`: UUID
- `createdAt`: RFC 3339 UTC timestamp
- `appVersion` and `platform`: diagnostics only
- `mode`: `portable-data`
- `sections`: entry name, schema version, record count, byte length, and SHA-256
- `omissions`: counts of local-media or non-portable rows intentionally excluded

Readers reject an unsupported major schema version before modifying storage. Unknown
future sections are ignored when their manifest entry marks them optional. Required
sections, declared counts, byte lengths, and checksums must match.

## Canonical identity

`data:<catalogue-id>` is the only portable remote-source identity. `local` is reserved
for device-local content and is never written to a portable archive. `unknown`,
`parser:*`, `script:*`, `JS_*`, `DD_*`, `MIHON_*`, `mihon:*`, numeric extension IDs,
and serialized platform source types are invalid in a version 1 archive.

Portable entity IDs are independent of local database primary keys:

- Manga input: UTF-8 `sourceId + NUL + contentKey`
- Chapter input: UTF-8 `mangaId + NUL + chapterKey`
- Output: lower-case SHA-256 hex

`contentKey` and `chapterKey` are opaque stable keys supplied by the data-driven source
runtime. They are normally canonical source-relative URLs. They must not be localized
titles, array positions, language-dependent strings, or platform hash codes.

Local databases may retain implementation-specific primary keys. Each adapter owns a
mapping between those keys and canonical archive IDs. Archive DTOs never contain Core
Data object IDs, Room row IDs, SQLDelight row IDs, Swift enum ordinals, Java enum names,
or generated hashes from retired engines.

## Portable entities

Every mutable row has `id`, `updatedAt`, and optional `deletedAt`. Timestamps are RFC
3339 UTC with millisecond precision. Deletes are tombstones so merge can distinguish a
real removal from an older backup.

- **Source:** canonical ID, catalogue revision, installed/pinned state, portable source
  preferences. The catalogue definition itself remains owned by the catalogue service.
- **Manga:** canonical ID, source ID, content key, title and metadata snapshot.
- **Chapter:** canonical ID, manga ID, chapter key, metadata snapshot.
- **Library:** manga membership, added time, update policy, and category memberships.
- **History:** manga/chapter checkpoint, page, percent, read duration, and timestamp.
- **Bookmark:** stable UUID, manga/chapter/page, note, timestamps.
- **Category:** stable UUID, title, sort order, timestamps.
- **Tracking:** stable composite identity, canonical service/status values, progress,
  score, dates, timestamps, and tombstone.
- **Preference:** only keys from the Nyora portable-preference registry. Values use a
  typed JSON representation.

The archive excludes sync credentials and sync cursors. It may be restored completely
offline. Cloud sync serializes the same canonical entity shapes but is not the backup
file format.

## Restore pipeline

All clients implement the same three phases.

### 1. Validate

- Enforce compressed and uncompressed size, record-count, path, and nesting limits.
- Reject duplicate entry names, absolute paths, traversal paths, symlinks, and zip bombs.
- Parse and validate the manifest, checksums, section schemas, canonical identities,
  timestamps, and cross-record references.
- Never mutate storage during validation.

### 2. Plan

Build an immutable restore plan containing additions, updates, deletions, unchanged
records, unresolved catalogue sources, omitted data, and validation warnings. Present
the summary before replace and when a merge has material conflicts.

### 3. Apply

- Pause outbound cloud sync and coalesced persistence observers.
- Apply the plan in one database transaction or a platform-equivalent shadow/checkpoint
  transaction.
- Roll back every portable section if any write or relationship resolution fails.
- Reload application state after commit, then resume sync and schedule one reconciliation.
- Never announce success or enqueue cloud writes before commit.

## Merge and replace rules

Merge matches rows by canonical ID. The newest `updatedAt` wins; if timestamps are
identical, lexical `archiveId` is the deterministic tie-breaker. A newer tombstone wins
over an older live row. Reading progress uses the newest checkpoint, not the numerically
highest chapter, so rereads and manual resets remain valid. Category membership and
library membership are ordinary timestamped relations rather than title-based unions.

Replace makes every portable dataset match the archive snapshot exactly. It does not
delete downloaded files, local-source media, credentials, or device-only settings.
Orphaned download cleanup is a separate user action.

## Platform architecture

The schema, fixtures, canonical identity algorithm, and behavioral conformance cases
live in the shared Nyora repository. Kotlin/JVM code provides the reference codec used
by macOS, Windows, and Linux helpers. Android uses the same contract in its native
backup repository. iOS implements a Swift codec and Core Data adapter, validated byte-
for-byte at the entity level against the shared golden fixtures.

Platform UI owns only file selection, restore-mode confirmation, progress, preview,
and result presentation. It transports raw bytes; it never decodes binary data as text.

## Legacy removal and local migration

- Existing canonical `data:*` rows remain.
- Existing resolved rows that still carry a retired alias are rewritten once to the
  canonical source and entity IDs inside a database migration.
- Unresolved `mihon:*`/`MIHON_*` placeholder rows and their relationships are removed.
- The `Missing Source` category is removed when it contains no canonical rows.
- `mihon-resolve-queue.json` and equivalent persisted bridge state are deleted.
- Old `.tachibk`, `.aib`, Android `.bk.zip`, and retired Nyora JSON files are not
  accepted by the new importer. The picker advertises `.nyorabk` only.
- Compatibility aliases are absent from archive parsing and new sync writes.

## Error handling and observability

Failures use stable categories: invalid archive, unsupported version, corrupt checksum,
unsafe archive, unsupported source, conflict, insufficient storage, database failure,
and cancelled operation. User messages identify the failed phase without leaking file
contents or credentials. Diagnostic logs contain archive ID, schema version, section,
and counts, never manga notes, tokens, cookies, or preference values.

Cancellation before apply is immediate. Cancellation during apply completes rollback
before returning. A crash during apply leaves either the previous database or the fully
committed replacement, never a partial restore.

## UI behavior

All platforms use the terms **Create backup**, **Restore backup**, **Merge**, and
**Replace**. File pickers use `.nyorabk`. Restore shows archive creation time, producing
platform, section counts, omissions, and validation warnings. Replace uses a destructive
confirmation explaining which portable datasets will be replaced. Success screens show
applied counts and unresolved catalogue sources.

## Verification

- Checked-in schema files and deterministic golden `.nyorabk` fixtures.
- Reference-codec tests for manifest/checksum/streaming behavior and archive safety.
- Cross-language fixture tests in Kotlin and Swift.
- Adapter round trips for Android Room, iOS Core Data, and desktop SQLDelight.
- Merge/replace conflict tests, tombstone tests, rollback injection, cancellation, corrupt
  archive, unsupported version, duplicate entry, traversal, and size-limit tests.
- End-to-end desktop tests prove raw binary HTTP/file transport.
- Static checks prove Mihon backup symbols, resources, endpoints, and document types are
  absent from active product code.

## Documentation deliverables

The repository also carries ecosystem-wide PRD, ERD, workflow map, system architecture,
UI/UX guidelines, and root `rules.md`. These documents describe the full Nyora product;
the unified backup and restore contract is a detailed architecture slice within them.

## Out of scope

- Backup of downloaded pages or local comic files.
- Backup of credentials, cookies, tokens, or sync sessions.
- Import from Mihon or any retired Nyora/Aidoku/Kotatsu backup format.
- A server dependency for local backup or restore.
- Redesigning the visual identity of each platform beyond consistent backup terminology
  and interaction states.
