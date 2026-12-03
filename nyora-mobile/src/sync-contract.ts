// Generated from nyora-engine/sync/nyora-sync.schema.json.
export const syncContract: Record<string,{keys:string[];defaults:Record<string,unknown>}> = {
  "nyora_manga": {
    "keys": [
      "id"
    ],
    "defaults": {
      "id": null,
      "title": "",
      "alt_titles": "[]",
      "url": "",
      "public_url": "",
      "rating": -1.0,
      "is_nsfw": false,
      "content_rating": null,
      "cover_url": "",
      "large_cover_url": null,
      "state": null,
      "authors": "[]",
      "source_ref": "{}",
      "description": "",
      "tags": "[]",
      "updated_at": ""
    }
  },
  "nyora_favourite": {
    "keys": [
      "manga_id"
    ],
    "defaults": {
      "manga_id": null,
      "added_at": "",
      "sort_key": 0,
      "deleted_at": null,
      "updated_at": ""
    }
  },
  "nyora_history": {
    "keys": [
      "manga_id"
    ],
    "defaults": {
      "manga_id": null,
      "source_id": "",
      "chapter_id": "",
      "chapter_title": "",
      "page": 0,
      "scroll": 0.0,
      "percent": 0.0,
      "chapters_count": 0,
      "updated_at": "",
      "deleted_at": null
    }
  },
  "nyora_bookmark": {
    "keys": [
      "id"
    ],
    "defaults": {
      "id": null,
      "manga_id": "",
      "chapter_id": "",
      "chapter_title": "",
      "page": 0,
      "scroll": 0.0,
      "note": "",
      "image_url": "",
      "percent": 0.0,
      "created_at": "",
      "updated_at": "",
      "deleted_at": null
    }
  },
  "nyora_category": {
    "keys": [
      "id"
    ],
    "defaults": {
      "id": null,
      "title": "",
      "sort_key": 0,
      "created_at": "",
      "updated_at": "",
      "deleted_at": null
    }
  },
  "nyora_manga_category": {
    "keys": [
      "manga_id",
      "category_id"
    ],
    "defaults": {
      "manga_id": null,
      "category_id": null,
      "updated_at": "",
      "deleted_at": null
    }
  },
  "nyora_update": {
    "keys": [
      "manga_id"
    ],
    "defaults": {
      "manga_id": null,
      "source_id": "",
      "last_chapter_count": 0,
      "new_chapters_count": 0,
      "latest_chapter_title": "",
      "last_synced_at": "",
      "updated_at": ""
    }
  },
  "nyora_source_prefs": {
    "keys": [
      "source_id"
    ],
    "defaults": {
      "source_id": null,
      "is_pinned": false,
      "is_enabled": true,
      "updated_at": ""
    }
  },
  "nyora_manga_prefs": {
    "keys": [
      "manga_id"
    ],
    "defaults": {
      "manga_id": null,
      "reader_mode": "",
      "brightness": 0.0,
      "contrast": 1.0,
      "saturation": 1.0,
      "hue": 0.0,
      "palette": "",
      "updated_at": ""
    }
  },
  "nyora_tracking": {
    "keys": [
      "manga_id",
      "tracker_id"
    ],
    "defaults": {
      "manga_id": null,
      "tracker_id": null,
      "remote_id": "",
      "source_id": "",
      "title": "",
      "status": "",
      "score": 0.0,
      "last_read_chapter": 0.0,
      "last_read_volume": 0,
      "total_chapters": 0,
      "total_volumes": 0,
      "chapter_offset": 0,
      "started_at": "",
      "finished_at": "",
      "comment": "",
      "updated_at": "",
      "deleted_at": null
    }
  },
  "nyora_extension_repos": {
    "keys": [
      "type",
      "base_url"
    ],
    "defaults": {
      "type": null,
      "base_url": null,
      "name": "",
      "short_name": "",
      "website": "",
      "signing_key_fingerprint": "",
      "created_at": "",
      "updated_at": "",
      "deleted_at": null
    }
  }
};
