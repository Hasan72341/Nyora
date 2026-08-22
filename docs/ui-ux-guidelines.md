# Nyora Portable Data Backup — UI/UX Guidelines

## Design intent

Backup and restore should feel native to each Nyora client while remaining
behaviorally identical. Keep each platform's existing SwiftUI, UIKit, Jetpack
Compose, or Compose Multiplatform components and accessibility conventions. This
is not a Tailwind, Shadcn, or web design system.

The interface should make three things immediately clear: what the archive
contains, what the chosen restore mode will change, and whether any mutation has
committed.

## Required terminology

Use these labels exactly across platforms:

| Action or state                | Label                         |
| ------------------------------ | ----------------------------- |
| Export action                  | **Create backup**             |
| Import action                  | **Restore backup**            |
| Safe default mode              | **Merge**                     |
| Destructive portable-data mode | **Replace**                   |
| File type                      | **Nyora backup** / `.nyorabk` |

Do not expose legacy product names or extensions in active UI. Avoid ambiguous
labels such as Import data, Restore JSON, Full backup, or Mihon backup.

## Information architecture

The Backup screen should contain:

1. A short data-only explanation.
2. **Create backup** as a primary action.
3. **Restore backup** as a primary or equally discoverable action.
4. Automatic backup settings, if supported by that platform.
5. A restore preview/result region that appears only after selection.

Do not present per-section toggles. A `.nyorabk` file is always a complete
portable snapshot; sections can be empty but are not optional in v1.

## Create backup experience

- State that library, reading progress, bookmarks, categories, tracking, and
  portable source settings are included.
- State that downloads, local media, credentials, cookies, and device settings
  are excluded.
- Suggest `nyora-backup.nyorabk`; use the native save/export sheet and the
  registered Nyora backup type.
- Disable duplicate Create actions while projection/encoding/file writing is
  active.
- Show success only after the destination confirms the write.
- Show creation/storage errors inline or in the platform-standard alert without
  exposing archive contents.

## Restore selection and preview

- The picker advertises `.nyorabk` only.
- After selection, show an indeterminate validating state. Do not display a
  usable Restore button until planning completes.
- Preview should include:
  - creation date/time in the user's locale while retaining UTC internally;
  - producing platform;
  - per-section additions, updates, deletions, and unchanged counts;
  - omissions with plain-language labels;
  - warnings;
  - unresolved catalogue sources.

- Prefer a compact section table/list with aligned counts. Zero counts may be
  visually de-emphasized but must remain available.
- Do not show raw manifest JSON, internal hashes, local database IDs, or source
  credentials.

## Mode selection

- Merge is selected for every newly buffered archive.
- Describe Merge as keeping the newest version of each portable item.
- Describe Replace as making portable Nyora data match this backup while
  preserving downloads, local media, and device-only data.
- Changing mode invalidates the prior plan and shows planning progress until the
  new preview is ready.
- Never remember Replace as the next session's default.

## Replace confirmation

Use a platform-standard destructive confirmation only after the Replace plan is
current.

Suggested structure:

- Title: **Replace portable Nyora data?**
- Body: **Your portable library, history, bookmarks, categories, tracking, and
  portable preferences will match this backup. Downloads, local media,
  credentials, and device-only settings will not be removed.**
- Destructive action: **Replace and restore**
- Safe action: **Cancel**

Do not imply that Replace erases the entire app or device.

## Progress and result states

The user-visible state order is:

```text
Idle → Validating → Planning → Preview → Confirming (Replace only)
→ Applying → Success or Failure
```

- Validation and planning are cancelable and side-effect-free.
- During apply, disable archive/mode changes. If cancellation is supported,
  label the rollback wait rather than returning early.
- Success shows applied counts and unresolved sources after commit, state
  reload, and post-commit publication.
- Failure names the phase: invalid archive, unsupported version, unsafe archive,
  corrupt checksum, planning conflict, insufficient storage, database failure,
  or cancellation.
- Never show success based only on an HTTP status, decoder response, or started
  background service.

## Concurrency behavior

- A second file selection supersedes earlier validation/preview work.
- Late callbacks from stale generations are ignored.
- Apply uses the exact immutable bytes and archive ID shown in preview.
- A new file selection is blocked or queued while apply is active.
- If an apply response indicates the transaction may have committed but response
  metadata is inconsistent, refresh application state and invalidate the plan
  before presenting a recoverable error.

## Accessibility and localization

- Use native semantic controls, focus order, Dynamic Type/font scaling,
  high-contrast colors, and screen-reader labels.
- Do not communicate Merge versus Replace or success versus failure by color
  alone.
- Count rows should read meaningfully to assistive technology, for example
  “Bookmarks: 3 additions, 1 update, 0 deletions, 8 unchanged.”
- Respect reduced-motion settings; no decorative animation is required.
- Keep strings localizable. File extensions, manifest values, source IDs, and
  schema terms are not translated.
- Use locale-aware display dates, but never round-trip the localized value into
  archive data.

## Responsive native layout

- On phones, use a single-column flow with the primary action reachable without
  horizontal scrolling.
- On tablets and desktop, the preview may use a two-column summary/details
  layout, but mode and final Restore action must remain in the same visual
  group.
- Long warning/source lists should scroll within the page, not expand alerts
  beyond the viewport.
- Use existing platform spacing, typography, iconography, and destructive-action
  tokens. Do not introduce a cross-platform CSS framework or a parallel
  design-token stack for this feature.

## Privacy copy

Preferred concise copy:

> Backups include portable Nyora data only. Downloads, local files, sign-in
> details, cookies, and device settings are not included.

Do not claim that the archive is encrypted. A `.nyorabk` is a standard ZIP whose
integrity is checked; users should store it as personal data.

## Acceptance checklist

- `.nyorabk` is the only selectable and saved type.
- Merge is the fresh default.
- Replace requires a current re-plan and explicit confirmation.
- Preview precedes mutation and shows all required summaries.
- Exact buffered bytes are retained until apply completes or the session is
  discarded.
- Buttons correctly disable during overlapping operations.
- Errors do not leak archive content or mark the operation successful.
- Automatic backup has no legacy section or sensitive-settings toggles.
- Accessibility labels and focus order cover every count, warning, mode, and
  confirmation action.

## Related documents

- [Product requirements](product-requirements.md)
- [User flows](user-flows.md)
- [System architecture](system-architecture.md)
