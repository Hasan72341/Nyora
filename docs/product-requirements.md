# Nyora Portable Data Backup — Product Requirements

**Status:** Version 1 contract implemented across the native Nyora architecture

**Platforms:** Android, iOS/iPadOS, macOS, Windows, and Linux

**Archive type:** `.nyorabk` (`application/vnd.nyora.backup`)

## Purpose

Nyora users need one dependable way to move their reading data between native
clients and to recover it after reinstalling or changing devices. Previous
platform-specific, Aidoku, Kotatsu, and Mihon-compatible backup paths could not
provide a single portable or transactional result.

Nyora Portable Data Backup replaces those paths with one Nyora-owned, versioned,
data-only archive. A backup produced on any supported native platform can be
validated, previewed, and restored on any other supported native platform
without a remote service or account dependency.

## Target users

- Readers moving their library and reading state between Android, Apple,
  Windows, and Linux devices.
- Readers recovering from device loss, app reinstall, or local database
  corruption.
- Privacy-conscious users who need an offline, inspectable archive without
  credentials or downloaded media.
- Nyora maintainers implementing a platform adapter or evolving the archive
  contract.

## Product goals

1. One `.nyorabk` v1 contract across all supported native clients.
2. Portable data only, with canonical identities independent of local database
   keys.
3. Validation and a side-effect-free preview before every restore.
4. Safe merge by default and explicit, confirmed replace when requested.
5. Atomic application across all portable sections, with no partial restore.
6. Byte-safe creation, file selection, HTTP transport, and automatic-backup
   storage.
7. Preservation of local-only and device-only data in both restore modes.
8. No active Mihon or retired Nyora/Aidoku/Kotatsu backup compatibility.

## Non-goals

- Backing up downloaded pages, local comics, thumbnails, caches, logs, or
  transient reader state.
- Backing up credentials, cookies, tokens, sync sessions, sync cursors, or other
  secrets.
- Backing up automatic-backup schedules or device presentation preferences.
- Importing `.tachibk`, `.aib`, `.bk.zip`, retired JSON/plist archives, or other
  legacy formats.
- Depending on Nyora Cloud to create or restore a local archive.
- Making the web client a v1 backup producer or consumer.
- Redesigning each platform's visual identity.

## Functional requirements

### Archive creation

- The client projects a fresh view of portable local state before export.
- The writer emits a standard ZIP with exactly these entries in this order:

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

- The manifest identifies `app.nyora.backup`, schema version `1`, and mode
  `portable-data`.
- Every section descriptor includes schema version, record count, byte length,
  lower-case SHA-256, and `optional: false`.
- For a fixed snapshot, output is deterministic: stable entry/record/key order,
  UTF-8, LF framing, zero ZIP timestamps, and no platform-local IDs.
- Repeated export without a structural local change returns the durable archive
  bytes unchanged.
- Automatic backups are complete portable snapshots and use the same repository
  and file format as manual backups.

### Validation and preview

- Import buffers the selected file's exact bytes once.
- Validation completes before planning or persistence mutation.
- Readers reject unsupported versions, malformed UTF-8/JSON/NDJSON, invalid
  timestamps or identities, missing or out-of-order entries, duplicate entries
  or entity IDs, unsafe paths, invalid references, checksum/count/length
  mismatches, encrypted/unsupported ZIP features, and configured size or
  compression-ratio violations.
- Planning is pure and reports archive metadata, omissions, warnings, unresolved
  valid catalogue sources, and per-section additions, updates, deletions, and
  unchanged counts.
- Preview and apply operate on the same immutable bytes and archive ID. A stale
  asynchronous preview must never replace newer state.

### Merge restore

- Merge is the default for each newly selected archive.
- Records match by canonical portable ID.
- The newest effective timestamp wins. A newer tombstone beats an older live
  row; equal timestamps use lexical `archiveId` as the deterministic
  tie-breaker.
- Reading progress follows the newest checkpoint, not the numerically greatest
  chapter or page, so rereads and manual resets are valid.
- Valid but unavailable `data:*` sources remain in the portable ledger and are
  reported as unresolved.

### Replace restore

- Selecting Replace triggers a new pure plan over the same buffered bytes.
- The user must explicitly confirm the destructive portable-data replacement.
- The resulting portable dataset matches the archive snapshot.
- Replace must not delete or alter local-source media, downloads, reader
  preferences, sessions, statistics, update logs, credentials, caches, or other
  excluded state.

### Atomic apply and sync

- Apply re-observes live state at the transaction boundary so changes made after
  preview are not silently lost.
- Portable database rows, the durable archive ledger, materialization baseline,
  and portable/local identity mappings commit in one transaction or equivalent
  checkpoint boundary.
- Failure or cancellation rolls back the entire portable mutation before
  returning.
- Outbound and inbound cloud sync entry points are quiesced while apply is
  active.
- A successful commit publishes staged non-database state, reloads application
  state, releases the barrier, and schedules exactly one reconciliation. A
  failed apply schedules none.

### Canonical identity

- `data:<catalogue-id>` is the only portable remote-source identity.
- Manga ID is lower-case SHA-256 of UTF-8 `sourceId + NUL + contentKey`.
- Chapter ID is lower-case SHA-256 of UTF-8 `mangaId + NUL + chapterKey`.
- Category and bookmark UUIDs remain stable across restart through
  collision-safe mappings.
- `local`, numeric source IDs, serialized native types, and retired `parser:*`,
  `script:*`, `JS_*`, `DD_*`, `MIHON_*`, and `mihon:*` aliases never appear in a
  v1 archive.

## Portable data

The portable model contains sources and source-portable preferences, global
allow-listed preferences, categories, manga metadata, chapters, library
membership and category links, reading history/checkpoints, bookmarks, and
tracking. Mutable records carry `updatedAt` and optional `deletedAt` tombstones.

The archive's `omissions` object reports intentionally excluded record counts
without embedding the excluded content.

## Success criteria

- A golden `.nyorabk` archive decodes and re-encodes byte-for-byte in the
  reference Kotlin codec and the native Swift codec.
- Android, iOS/iPadOS, macOS, Windows, and Linux use `.nyorabk` and raw bytes
  end to end.
- Merge and Replace produce the same plan and materialized portable result for
  equivalent inputs on every platform.
- Failure injection proves no partial durable restore and no post-failure
  reconciliation.
- Static audits find no active legacy picker, document type, importer, exporter,
  Mihon bridge, or noncanonical source write.
- Platform-specific verification constraints are recorded rather than hidden;
  see
  [System Architecture](system-architecture.md#verification-status-and-known-constraints).

## Related documents

- [Entity relationship model](data-model.md)
- [User flows](user-flows.md)
- [System architecture](system-architecture.md)
- [UI/UX guidelines](ui-ux-guidelines.md)
- [AI implementation rules](../rules.md)
- [Authoritative v1 design](superpowers/specs/2026-08-21-unified-nyora-backup-design.md)
