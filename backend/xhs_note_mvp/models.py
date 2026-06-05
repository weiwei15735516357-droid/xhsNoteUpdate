from dataclasses import dataclass


@dataclass(frozen=True)
class FeishuSettings:
    app_id: str
    app_secret: str
    app_token: str
    table_id: str
    view_id: str = ""
    cover_mode: str = "attachment"


@dataclass(frozen=True)
class ServerSettings:
    host: str = "127.0.0.1"
    port: int = 8766


@dataclass(frozen=True)
class AppConfig:
    feishu: FeishuSettings
    server: ServerSettings
