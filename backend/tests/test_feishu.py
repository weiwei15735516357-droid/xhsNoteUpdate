from xhs_note_mvp.feishu import build_create_records_payload


def test_build_create_records_payload_wraps_fields():
    records = [
        {"fields": {"笔记ID": "abc", "笔记标题": "标题"}},
        {"fields": {"笔记ID": "def", "笔记标题": "标题2"}},
    ]

    assert build_create_records_payload(records) == {
        "records": [
            {"fields": {"笔记ID": "abc", "笔记标题": "标题"}},
            {"fields": {"笔记ID": "def", "笔记标题": "标题2"}},
        ]
    }
