# Nyora Portable Data Backup — User Flows

## Shared interaction model

All native clients use the same concepts: **Create backup**, **Restore backup**,
**Merge**, and **Replace**. Merge is always the initial mode. Restore never
mutates data until a validated plan has been shown and the user starts apply.

```mermaid
flowchart TD
    A[Choose Restore backup] --> B[Pick one .nyorabk file]
    B --> C[Buffer exact bytes once]
    C --> D{Validate archive}
    D -->|Invalid| E[Show phase-specific error; no mutation]
    D -->|Valid| F[Plan Merge without mutation]
    F --> G[Show metadata, counts, omissions, warnings, unresolved sources]
    G --> H{Restore mode}
    H -->|Merge| I[Apply]
    H -->|Replace| J[Re-plan Replace over the same bytes]
    J --> K[Show destructive confirmation]
    K -->|Cancel| G
    K -->|Confirm| I
    I --> L[Re-observe live state and acquire sync barrier]
    L --> M{Atomic transaction}
    M -->|Rollback| N[Show failure; no reconciliation]
    M -->|Commit| O[Publish staged state and reload]
    O --> P[Release barrier and reconcile exactly once]
    P --> Q[Show applied counts]
```

## Flow 1: Create a manual backup

1. The user opens Backup and chooses **Create backup**.
2. Nyora projects all portable state from the live store.
3. The repository reconciles that projection against its durable baseline. A
   local edit or hard delete is timestamped once; unchanged imported fields and
   tombstones remain intact.
4. Nyora encodes a deterministic `.nyorabk` archive.
5. The native save flow suggests `nyora-backup.nyorabk` and writes raw bytes.
6. Success appears only after the file write completes. The UI may show creation
   time, section counts, and omission counts.

Failure behavior:

- Cancellation leaves state unchanged and is not shown as an error.
- Encoding, storage, or file-provider failure produces a clear Create backup
  error.
- Archive bytes are never converted to text, logged, or uploaded unless the user
  chose an existing in-scope integration such as automatic storage or sharing.

## Flow 2: Preview and merge

1. The user chooses **Restore backup** and selects one `.nyorabk` file.
2. Nyora copies/buffers the exact file bytes once; a mutable provider URL is not
   reopened for apply.
3. The codec validates ZIP safety, manifest integrity, schemas, identities,
   timestamps, and the record graph.
4. Nyora computes a pure Merge plan against current portable data.
5. The preview shows:
   - archive creation time and producing platform;
   - additions, updates, deletions, and unchanged counts per section;
   - intentionally omitted counts;
   - warnings and unresolved but valid catalogue source IDs.

6. The user chooses **Restore**.
7. Apply re-observes live state, enters the sync barrier, recomputes the
   transaction target, and commits all portable changes plus
   ledger/baseline/maps atomically.
8. Nyora reloads visible state and shows applied counts.

Merge is suitable for normal device-to-device transfer because newest-write-wins
retains newer local edits.

## Flow 3: Replace portable data

1. From a valid preview, the user chooses **Replace**.
2. Nyora invalidates the Merge plan and computes a Replace plan over the same
   buffered bytes.
3. The user reviews the updated counts.
4. Choosing Restore opens a destructive confirmation explaining that portable
   Nyora data will match the archive while downloads, local media, credentials,
   and device-only data remain untouched.
5. Cancel returns to the preview without mutation.
6. Confirm follows the same atomic apply flow as Merge.

Replace is never inferred from a previous session, archive, or platform
preference.

## Flow 4: Automatic backup

1. The scheduler requests a full portable snapshot from the same backup
   repository used by manual creation.
2. Nyora encodes `.nyorabk` bytes with no section toggles and no
   sensitive-setting option.
3. The platform stores or shares the archive through its configured
   automatic-backup integration.
4. Retention cleanup targets only managed `.nyorabk` files and does not scan or
   remove unrelated user files.

Automatic backup never bypasses validation/encoding rules and never falls back
to a legacy format.

## Flow 5: Invalid, unsupported, or legacy file

1. The file picker advertises `.nyorabk` only.
2. A file with `.aib`, `.tachibk`, `.bk.zip`, `.json`, `.plist`, or another
   retired extension is rejected before restore.
3. A renamed but invalid `.nyorabk` fails validation.
4. The UI identifies the failed phase—selection, validation, planning, or
   apply—without exposing archive content.
5. No database, bookmark store, sync state, or durable ledger is changed.

There is no compatibility prompt or conversion path. Users must create a current
Nyora backup from a supported client.

## Flow 6: Concurrency and stale operations

- Selecting a newer file invalidates all preview/apply eligibility for the older
  file.
- Changing Merge/Replace invalidates the earlier plan until re-planning
  finishes.
- Generation tokens prevent late responses from publishing stale state.
- Apply cannot start while planning is incomplete or another apply is active.
- A new archive cannot replace the in-flight immutable payload.
- Success is not announced until durable commit and required state publication
  complete.

## Restore state machine

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Validating: select .nyorabk
    Validating --> Failed: invalid/cancelled
    Validating --> Planning: valid; mode=merge
    Planning --> Preview: current plan published
    Planning --> Failed: validation/plan error
    Preview --> Planning: change mode
    Preview --> ConfirmReplace: apply replace
    ConfirmReplace --> Preview: cancel
    ConfirmReplace --> Applying: confirm
    Preview --> Applying: apply merge
    Applying --> Failed: rollback complete
    Applying --> Succeeded: commit + publish + reload
    Failed --> Idle: dismiss/retry
    Succeeded --> Idle: done
```

## Related documents

- [Product requirements](product-requirements.md)
- [System architecture](system-architecture.md)
- [UI/UX guidelines](ui-ux-guidelines.md)
- [Entity relationship model](data-model.md)
