from xhs_note_mvp.config import parse_feishu_base_url


def test_parse_feishu_base_url_extracts_base_table_and_view():
    parsed = parse_feishu_base_url(
        "https://my.feishu.cn/base/EQWWbPpGBaPEdXsUreKcWbH7nVg?table=tblTPtfTPH2fDaBo&view=vewOO7Jtjm"
    )

    assert parsed == {
        "app_token": "EQWWbPpGBaPEdXsUreKcWbH7nVg",
        "table_id": "tblTPtfTPH2fDaBo",
        "view_id": "vewOO7Jtjm",
    }
