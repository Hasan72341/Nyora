# Nyora Coding Rules

These rules apply to agents and contributors working in this repository or any
Nyora native-client repository. Direct user instructions override this file.
When requirements conflict or the contract must change, update the product and
architecture documents first.

## Sources of truth

Read these before changing backup, restore, persistence, source identity, or
sync behavior:

1. [Product requirements](docs/product-requirements.md)
2. [Entity relationship model](docs/data-model.md)
3. [User flows](docs/user-flows.md)
4. [System architecture](docs/system-architecture.md)
5. [UI/UX guidelines](docs/ui-ux-guidelines.md)
6. [Unified backup v1 design](docs/superpowers/specs/2026-08-21-unified-nyora-backup-design.md)

The checked-in manifest schema, identity vectors, golden `.nyorabk` fixture, and
shared Kotlin reference codec are authoritative for wire behavior. Do not infer
a wire field from a platform database model.

## Non-negotiable backup contract

- Use `.nyorabk`, MIME `application/vnd.nyora.backup`, format
  `app.nyora.backup`, schema version `1`, and mode `portable-data`.
- Preserve the exact v1 entry set and order. All nine data sections are required
  and have `optional: false`.
- Transport archives as bytes (`ByteArray`/`Data`), never as `String`, base64 in
  JSON, plist, or an intermediate legacy DTO.
- Encode deterministic UTF-8 JSON/NDJSON, LF framing, stable ordering,
  lower-case hashes, and zero ZIP timestamps.
- Validate archive structure, bounds, manifest integrity, schemas, identities,
  timestamps, duplicates, and references before planning or mutation.
- Treat `data:<catalogue-id>` as the only portable remote-source identity.
- Compute manga and chapter IDs with the specified UTF-8 NUL-delimited SHA-256
  algorithms. Never use a local primary key, URL hash, language title, enum
  serialization, or platform hash code.
- Keep Merge as the default. Replace always requires a fresh plan over the same
  bytes and explicit confirmation.
- Keep planning pure. Apply must re-observe live state and commit portable rows,
  ledger, baseline, and identity maps atomically.
- Quiesce all sync entry points during apply. Reconcile exactly once after
  success and never after failure.

## Data-only boundary

Include only canonical sources and source-portable preferences, allow-listed
portable preferences, categories, manga, chapters, library/category membership,
reading history, bookmarks, and tracking.

Never add downloads, local media/files, thumbnails, caches, logs, reader
sessions, update logs, statistics, credentials, cookies, tokens, sync
sessions/cursors, automatic-backup settings, or device presentation preferences
to an archive.

Restore mutations must be scoped to canonical portable or durably managed rows.
Do not use global deletes, broad relationship clears, or delete/reinsert
operations that can cascade into excluded/local state.

## No legacy compatibility

- Do not add or retain an active `.tachibk`, `.aib`, `.bk.zip`, JSON, plist,
  protobuf, gzip, Mihon, Aidoku, Tachiyomi, or Kotatsu backup importer/exporter.
- Do not advertise retired extensions in pickers, document types, MIME filters,
  UI strings, automatic backup, sharing, or notifications.
- Do not add Mihon resolver routes, queues, memo bags, numeric source bridges,
  source variants, or compatibility aliases to active runtime code.
- Legacy identifiers may appear only in a bounded one-time migration/purge
  implementation, explicit rejection tests, or historical documentation. They
  must not appear in new archive or sync writes.
- Do not silently convert a retired archive. Reject it without persistence
  mutation.

## Persistence rules

- Maintain a durable authoritative archive ledger, materialization baseline, and
  collision-safe portable/local identity maps in the same transactional database
  as portable materialization.
- Preserve exact imported fields that the native database cannot represent.
- Observe each local structural edit or hard delete once; repeated unchanged
  exports must be byte-stable.
- Represent portable deletion with tombstones. Do not physically delete a parent
  when doing so could remove downloads, preferences, sessions, statistics, or
  another excluded child.
- Keep category and bookmark identities stable across restart. Do not derive
  category identity from title or a collision-prone hash.
- Keep uncategorized implementation sentinels identity-mapped and out of
  management/sync/export views while preserving uncategorized library
  visibility.
- Stage non-database bookmark changes until the database transaction succeeds.
  Durable ledger state is the restart authority.

## Platform boundaries

- Shared desktop helper: Kotlin/JVM, kotlinx.serialization, ZIP/SHA-256,
  SQLDelight, and a loopback raw-byte REST boundary.
- Android: native Kotlin codec, Room transaction, Android file/service flows,
  and a sync barrier covering every public sync entry point.
- iOS/iPadOS: native Swift `Codable`, CryptoKit, ZIPFoundation, Core Data
  background-context save, and staged publication for non-Core-Data bookmarks.
- macOS: native SwiftUI/session UI and raw `Data` bridge to the shared helper.
- Windows/Linux: Compose Multiplatform UI and raw `ByteArray` bridge to the
  shared helper.
- UI code owns selection, confirmation, progress, and presentation. It must not
  implement an alternate codec or persistence merge algorithm.
- Use each client's existing native UI stack. Do not introduce Tailwind, Shadcn,
  or a web styling framework into native apps.

## Development workflow

- Inspect the target repository's status before editing. Preserve unrelated and
  user-owned changes.
- Write focused failing tests before production behavior changes. Keep fixtures
  literal when testing identities, golden bytes, or legacy rejection.
- Make small, coherent, platform-owned commits. Do not push, publish, deploy,
  change signing, or bump versions unless explicitly requested.
- Never weaken validation or skip a failing test to make a gate pass.
- Keep the reference contract and every native implementation synchronized. A
  contract change requires schema, golden fixture, cross-codec tests, docs, and
  all platform adapters in the same rollout.
- Use injected clocks/archive IDs for deterministic reconciliation tests.
- Prefer explicit repository, projector, planner, materializer, codec, and
  sync-barrier interfaces over UI-to-database coupling.

## Required verification

For a backup change, run the narrowest affected tests first, then all feasible
platform tests/builds:

- deterministic golden decode/re-encode and literal identity vectors;
- unsafe/corrupt archive and bounded-input matrix;
- pure Merge/Replace, tombstone, tie-break, reread, and unresolved-source
  planning;
- adapter projection/materialization, excluded-data preservation, restart
  durability, collision mapping, rollback injection, and exactly-once sync
  reconciliation;
- raw-byte file/HTTP transport and UI session concurrency;
- static searches for active legacy extensions/symbols and noncanonical new
  writes;
- `git diff --check` and an exact staged-file audit.

If the host cannot run a device/simulator/native package, compile the relevant
test target, run the strongest available generic build, record the exact
constraint, and leave the runtime gate for suitable hardware/CI. Do not describe
an unexecuted test as passing.

## Security and diagnostics

- Treat every archive as untrusted input regardless of extension or origin.
- Do not log archive bodies, bookmark notes, preference values, tokens, cookies,
  or credentials.
- Stable diagnostics may include phase, archive ID, schema version, section, and
  counts.
- Do not access the network to validate or restore an archive. Unavailable valid
  sources are warnings, not a reason to mutate identities or fetch secrets.
- Cancellation during apply returns only after rollback completes.

## Documentation discipline

Update these six documents when product scope, entity fields, workflow,
architecture, native interaction, or agent constraints change. Keep descriptions
factual: distinguish implemented behavior, verified behavior, and
environment-limited verification.
