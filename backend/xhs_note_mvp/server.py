import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

from .config import load_config, parse_feishu_base_url, save_config
from .feishu import FeishuClient
from .models import AppConfig, FeishuSettings
from .normalizer import normalize_notes


class AppState:
    def __init__(self, config_path: Path):
        self.config_path = config_path
        self.config = load_config(config_path)
        self.feishu = FeishuClient(self.config.feishu)

    def update_feishu(self, payload: dict):
        parsed = parse_feishu_base_url(payload.get("baseUrl", ""))
        feishu = FeishuSettings(
            app_id=payload.get("appId", self.config.feishu.app_id),
            app_secret=payload.get("appSecret", self.config.feishu.app_secret),
            app_token=parsed.get("app_token") or self.config.feishu.app_token,
            table_id=parsed.get("table_id") or self.config.feishu.table_id,
            view_id=parsed.get("view_id") or self.config.feishu.view_id,
            cover_mode=self.config.feishu.cover_mode,
        )
        self.config = AppConfig(feishu=feishu, server=self.config.server)
        self.feishu = FeishuClient(feishu)
        save_config(self.config_path, self.config)


def make_handler(state: AppState):
    class Handler(BaseHTTPRequestHandler):
        def do_OPTIONS(self):
            self._send_json({"ok": True})

        def do_GET(self):
            path = urlparse(self.path).path
            if path == "/api/health":
                self._send_json({"ok": True})
                return
            if path == "/api/config":
                self._handle_get_config()
                return
            if path == "/api/notes/pending-upload":
                self._handle_pending_upload()
                return
            self._send_json({"ok": False, "error": "Not found"}, status=404)

        def do_POST(self):
            path = urlparse(self.path).path
            if path == "/api/notes/collect":
                self._handle_collect()
                return
            if path == "/api/config":
                self._handle_update_config()
                return
            self._send_json({"ok": False, "error": "Not found"}, status=404)

        def _handle_get_config(self):
            self._send_json(
                {
                    "ok": True,
                    "feishu": {
                        "appId": state.config.feishu.app_id,
                        "appToken": state.config.feishu.app_token,
                        "tableId": state.config.feishu.table_id,
                        "viewId": state.config.feishu.view_id,
                    },
                }
            )

        def _handle_update_config(self):
            payload = self._read_json()
            try:
                state.update_feishu(payload)
                self._send_json({"ok": True})
            except Exception as exc:
                self._send_json({"ok": False, "error": str(exc)}, status=400)

        def _handle_collect(self):
            payload = self._read_json()
            notes = normalize_notes(payload.get("notes", []), cover_mode=state.config.feishu.cover_mode)
            try:
                prepared = state.feishu.prepare_attachment_fields(notes)
                result = state.feishu.create_records(prepared)
                created = len(result.get("data", {}).get("records", [])) or len(notes)
                self._send_json({"ok": True, "created": created, "duplicated": 0, "failed": 0})
            except Exception as exc:
                self._send_json({"ok": False, "created": 0, "duplicated": 0, "failed": len(notes), "error": str(exc)}, status=500)

        def _handle_pending_upload(self):
            try:
                records = state.feishu.list_records()
                self._send_json({"ok": True, "records": records})
            except Exception as exc:
                self._send_json({"ok": False, "records": [], "error": str(exc)}, status=500)

        def _read_json(self):
            length = int(self.headers.get("Content-Length", "0"))
            if length == 0:
                return {}
            raw = self.rfile.read(length).decode("utf-8")
            return json.loads(raw or "{}")

        def _send_json(self, payload: dict, status: int = 200):
            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, format, *args):
            return

    return Handler


def run(config_path: str | Path):
    state = AppState(Path(config_path))
    server = ThreadingHTTPServer((state.config.server.host, state.config.server.port), make_handler(state))
    print(f"XHS Note MVP backend listening on http://{state.config.server.host}:{state.config.server.port}")
    server.serve_forever()
