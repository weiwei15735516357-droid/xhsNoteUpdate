from xhs_note_mvp.normalizer import (
    build_duplicate_key,
    extract_note_id,
    map_note_to_feishu_fields,
)


def test_extract_note_id_from_explore_url():
    assert (
        extract_note_id("https://www.xiaohongshu.com/explore/65f12abc000000001203abcd?xsec_token=abc")
        == "65f12abc000000001203abcd"
    )


def test_extract_note_id_from_discovery_item_url():
    assert (
        extract_note_id("https://www.xiaohongshu.com/discovery/item/65f12abc000000001203abcd")
        == "65f12abc000000001203abcd"
    )


def test_build_duplicate_key_prefers_note_id():
    note = {"noteId": "abc123", "noteUrl": "https://www.xiaohongshu.com/explore/abc123"}

    assert build_duplicate_key(note) == "id:abc123"


def test_build_duplicate_key_falls_back_to_url():
    note = {"noteUrl": "https://www.xiaohongshu.com/search_result?keyword=test"}

    assert build_duplicate_key(note) == "url:https://www.xiaohongshu.com/search_result"


def test_map_note_to_feishu_fields_uses_user_table_names():
    note = {
        "noteUrl": "https://www.xiaohongshu.com/explore/abc123",
        "noteId": "abc123",
        "title": "测试标题",
        "body": "测试正文",
        "topics": ["#话题1", "#话题2"],
        "author": "测试作者",
        "coverUrl": "https://sns-img.example/cover.jpg",
        "publishTime": "2026-05-27",
        "likedCount": "12",
        "collectedCount": "3",
        "commentCount": "4",
    }

    assert map_note_to_feishu_fields(note, cover_mode="url") == {
        "笔记链接": "https://www.xiaohongshu.com/explore/abc123",
        "笔记ID": "abc123",
        "笔记标题": "测试标题",
        "正文": "测试正文",
        "原文话题": "#话题1 #话题2",
        "作者昵称": "测试作者",
        "封面图": [{"link": "https://sns-img.example/cover.jpg", "text": "封面图"}],
        "发布时间": "2026-05-27",
        "点赞数": "12",
        "收藏数": "3",
        "评论数": "4",
    }


def test_map_note_to_feishu_fields_skips_attachment_cover_until_uploaded():
    note = {
        "noteUrl": "https://www.xiaohongshu.com/explore/abc123",
        "coverUrl": "https://sns-img.example/cover.jpg",
    }

    fields = map_note_to_feishu_fields(note, cover_mode="attachment")

    assert "封面图" not in fields
