from urllib.parse import urlparse, urlunparse


FEISHU_FIELD_NAMES = {
    "noteUrl": "笔记链接",
    "noteId": "笔记ID",
    "title": "笔记标题",
    "body": "正文",
    "topics": "原文话题",
    "author": "作者昵称",
    "coverUrl": "封面图",
    "publishTime": "发布时间",
    "likedCount": "点赞数",
    "collectedCount": "收藏数",
    "commentCount": "评论数",
}


def extract_note_id(note_url: str) -> str:
    path_parts = [part for part in urlparse(note_url or "").path.split("/") if part]
    for marker in ("explore", "item"):
        if marker in path_parts:
            index = path_parts.index(marker)
            if index + 1 < len(path_parts):
                return path_parts[index + 1]
    return ""


def canonical_url(note_url: str) -> str:
    parsed = urlparse(note_url or "")
    return urlunparse((parsed.scheme, parsed.netloc, parsed.path.rstrip("/"), "", "", ""))


def build_duplicate_key(note: dict) -> str:
    note_id = (note.get("noteId") or extract_note_id(note.get("noteUrl", ""))).strip()
    if note_id:
        return f"id:{note_id}"
    return f"url:{canonical_url(note.get('noteUrl', ''))}"


def _link_value(url: str, text: str) -> dict:
    return {"link": url, "text": text}


def map_note_to_feishu_fields(note: dict, cover_mode: str = "attachment") -> dict:
    note_url = note.get("noteUrl", "")
    note_id = note.get("noteId") or extract_note_id(note_url)
    cover_url = note.get("coverUrl", "")

    fields = {
        FEISHU_FIELD_NAMES["noteUrl"]: note_url if note_url else None,
        FEISHU_FIELD_NAMES["noteId"]: note_id,
        FEISHU_FIELD_NAMES["title"]: note.get("title", ""),
        FEISHU_FIELD_NAMES["body"]: note.get("body", ""),
        FEISHU_FIELD_NAMES["topics"]: " ".join(note.get("topics", [])) if isinstance(note.get("topics"), list) else note.get("topics", ""),
        FEISHU_FIELD_NAMES["author"]: note.get("author", ""),
        FEISHU_FIELD_NAMES["publishTime"]: note.get("publishTime", ""),
        FEISHU_FIELD_NAMES["likedCount"]: note.get("likedCount", ""),
        FEISHU_FIELD_NAMES["collectedCount"]: note.get("collectedCount", ""),
        FEISHU_FIELD_NAMES["commentCount"]: note.get("commentCount", ""),
    }
    if cover_url and cover_mode == "url":
        fields[FEISHU_FIELD_NAMES["coverUrl"]] = [_link_value(cover_url, "封面图")]
    return {key: value for key, value in fields.items() if value not in (None, "")}


def normalize_notes(notes: list[dict], cover_mode: str = "attachment") -> list[dict]:
    seen = set()
    normalized = []
    for note in notes:
        duplicate_key = build_duplicate_key(note)
        if duplicate_key in seen:
            continue
        seen.add(duplicate_key)
        normalized.append(
            {
                "duplicateKey": duplicate_key,
                "fields": map_note_to_feishu_fields(note, cover_mode=cover_mode),
                "raw": note,
            }
        )
    return normalized
