# Nyora Portable Data Backup — Entity Relationship Model

## Model boundary

This ERD describes the portable v1 contract, not a single shared physical
database. Android maps it to Room, iOS/iPadOS maps it to Core Data, and the
shared desktop helper maps it to SQLDelight. Local primary keys and excluded
device data remain private to each adapter.

```mermaid
erDiagram
    ARCHIVE_MANIFEST ||--|{ SECTION_DESCRIPTOR : authenticates
    SOURCE ||--o{ MANGA : owns
    MANGA ||--o{ CHAPTER : contains
    MANGA ||--o| LIBRARY : may_join
    LIBRARY }o--o{ CATEGORY : categorizes
    MANGA ||--o{ HISTORY : checkpoints
    CHAPTER o|--o{ HISTORY : may_identify
    MANGA ||--o{ BOOKMARK : owns
    CHAPTER o|--o{ BOOKMARK : may_identify
    MANGA ||--o{ TRACKING : tracks

    ARCHIVE_MANIFEST {
        string format "app.nyora.backup"
        int schemaVersion "1"
        uuid archiveId PK
        timestamp createdAt
        string appVersion
        string platform
        string mode "portable-data"
        map omissions
    }

    SECTION_DESCRIPTOR {
        string entry PK
        int schemaVersion
        int recordCount
        long byteLength
        sha256 sha256
        boolean optional "false in v1"
    }

    SOURCE {
        string id PK "data:catalogue-id"
        string catalogueRevision
        boolean installed
        boolean pinned
        json_map preferences
        timestamp updatedAt
        timestamp deletedAt "nullable"
    }

    CATEGORY {
        uuid id PK
        string title
        int sortOrder
        timestamp updatedAt
        timestamp deletedAt "nullable"
    }

    PREFERENCE {
        string id PK "same as key"
        string key UK
        json value
        timestamp updatedAt
        timestamp deletedAt "nullable"
    }

    MANGA {
        sha256 id PK
        string sourceId FK
        string contentKey
        string title
        string description "nullable"
        string author "nullable"
        string artist "nullable"
        string_list genres
        string coverUrl "nullable"
        timestamp updatedAt
        timestamp deletedAt "nullable"
    }

    CHAPTER {
        sha256 id PK
        sha256 mangaId FK
        string chapterKey
        string name
        double number "nullable"
        timestamp uploadedAt "nullable"
        timestamp updatedAt
        timestamp deletedAt "nullable"
    }

    LIBRARY {
        sha256 id PK "same as mangaId"
        sha256 mangaId FK
        timestamp addedAt
        uuid_list categoryIds
        string updatePolicy "nullable"
        timestamp updatedAt
        timestamp deletedAt "nullable"
    }

    HISTORY {
        string id PK "mangaId:chapterId"
        sha256 mangaId FK
        sha256 chapterId FK "nullable"
        int page "nullable"
        double percent "nullable"
        long readDurationSeconds "nullable"
        timestamp updatedAt
        timestamp deletedAt "nullable"
    }

    BOOKMARK {
        uuid id PK
        sha256 mangaId FK
        sha256 chapterId FK "nullable"
        int page "nullable"
        string note "nullable"
        timestamp updatedAt
        timestamp deletedAt "nullable"
    }

    TRACKING {
        string id PK "stable composite identity"
        sha256 mangaId FK
        string service
        string status
        double progress "nullable"
        double score "nullable"
        timestamp updatedAt
        timestamp deletedAt "nullable"
    }
```

`PREFERENCE` is an independent registry section and therefore has no required
foreign key. Source-specific portable preferences are stored on
`SOURCE.preferences`.

## Archive section mapping

<!-- markdownlint-disable MD013 -->

| Entry              | Encoding             | Root model                                  |
| ------------------ | -------------------- | ------------------------------------------- |
| `manifest.json`    | JSON object          | `ARCHIVE_MANIFEST` and `SECTION_DESCRIPTOR` |
| `sources.json`     | JSON array           | `SOURCE`                                    |
| `categories.json`  | JSON array           | `CATEGORY`                                  |
| `preferences.json` | JSON array           | `PREFERENCE`                                |
| `manga.ndjson`     | LF-terminated NDJSON | `MANGA`                                     |
| `chapters.ndjson`  | LF-terminated NDJSON | `CHAPTER`                                   |
| `library.ndjson`   | LF-terminated NDJSON | `LIBRARY`                                   |
| `history.ndjson`   | LF-terminated NDJSON | `HISTORY`                                   |
| `bookmarks.ndjson` | LF-terminated NDJSON | `BOOKMARK`                                  |
| `tracking.ndjson`  | LF-terminated NDJSON | `TRACKING`                                  |

<!-- markdownlint-enable MD013 -->

All nine data sections are required in v1, including empty sections. Object-key
order is not semantic, but canonical writers use deterministic ordering.

## Identity and reference invariants

- `SOURCE.id` must begin with `data:` and contain a valid lower-case catalogue
  ID.
- `MANGA.id = sha256(sourceId + NUL + contentKey)` using UTF-8 and lower-case
  hexadecimal output.
- `CHAPTER.id = sha256(mangaId + NUL + chapterKey)` using the same encoding.
- Every manga source, chapter manga, library manga/category, history
  manga/chapter, bookmark manga/chapter, and tracking manga reference must
  resolve inside the validated snapshot.
- A history or bookmark chapter must belong to its declared manga.
- IDs are unique within every section. A duplicate is invalid, even if both rows
  are identical.
- Timestamps use RFC 3339 UTC with millisecond precision. `deletedAt` is the
  tombstone clock when it is later than `updatedAt`.
- Portable identifiers never expose Room IDs, Core Data object URIs, SQLDelight
  row IDs, Swift enum ordinals, JVM hash codes, or retired source aliases.

## Adapter-owned durability model

Each persistence adapter stores the following metadata in the same transactional
database as its portable projection:

```mermaid
erDiagram
    BACKUP_STATE ||--o{ IDENTITY_MAP : stabilizes

    BACKUP_STATE {
        string singletonId PK
        bytes archiveBytes
        bytes materializationBaseline
    }

    IDENTITY_MAP {
        string kind PK
        string portableId PK
        string localKey UK
    }
```

- `archiveBytes` is the authoritative portable ledger, including tombstones,
  unresolved valid sources, and fields a native store cannot materialize.
- `materializationBaseline` is the last structural native projection. Export
  compares fresh state to this baseline so each local edit or hard delete is
  observed once.
- `IDENTITY_MAP` provides restart-stable, collision-safe category, bookmark,
  manga, and adapter-specific mappings.
- Ledger, baseline, identity changes, and portable row materialization commit
  together. Side files are not authoritative.

## Excluded relationships

Downloads, local-source manga, local media, reader sessions, update logs,
statistics, device preferences, credentials, cookies, tokens, caches, and sync
cursors are deliberately absent. Restore code must scope mutations so these rows
and their relationships remain unchanged even when Replace is selected.

## Related documents

- [Product requirements](product-requirements.md)
- [User flows](user-flows.md)
- [System architecture](system-architecture.md)
- [Authoritative v1 design](superpowers/specs/2026-08-21-unified-nyora-backup-design.md)
