import json
import mimetypes
import uuid
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from .models import FeishuSettings


FEISHU_API = "https://open.feishu.cn/open-apis"


def build_create_records_payload(records: list[dict]) -> dict:
    return {"records": [{"fields": record["fields"]} for record in records]}


class FeishuClient:
    def __init__(self, settings: FeishuSettings):
        self.settings = settings
        self._tenant_token = ""

    def tenant_access_token(self) -> str:
        if self._tenant_token:
            return self._tenant_token
        response = self._request(
            "POST",
            "/auth/v3/tenant_access_token/internal",
            body={
                "app_id": self.settings.app_id,
                "app_secret": self.settings.app_secret,
            },
            auth=False,
        )
        self._tenant_token = response["tenant_access_token"]
        return self._tenant_token

    def create_records(self, records: list[dict]) -> dict:
        if not records:
            return {"created": 0}
        path = (
            f"/bitable/v1/apps/{self.settings.app_token}"
            f"/tables/{self.settings.table_id}/records/batch_create"
        )
        return self._request("POST", path, body=build_create_records_payload(records))

    def prepare_attachment_fields(self, records: list[dict]) -> list[dict]:
        if self.settings.cover_mode != "attachment":
            return records

        prepared = []
        for record in records:
            fields = dict(record["fields"])
            cover_url = record.get("raw", {}).get("coverUrl", "")
            if cover_url:
                try:
                    file_token = self.upload_image_from_url(cover_url)
                    fields["封面图"] = [{"file_token": file_token}]
                except Exception:
                    fields.pop("封面图", None)
            prepared.append({"fields": fields, "raw": record.get("raw", {})})
        return prepared

    def upload_image_from_url(self, image_url: str) -> str:
        image_request = Request(image_url, headers={"User-Agent": "Mozilla/5.0"})
        with urlopen(image_request, timeout=30) as image_response:
            content = image_response.read()
            content_type = image_response.headers.get_content_type() or "image/jpeg"

        ext = mimetypes.guess_extension(content_type) or ".jpg"
        file_name = f"xhs-cover-{uuid.uuid4().hex}{ext}"
        fields = {
            "file_name": file_name,
            "parent_type": "bitable_file",
            "parent_node": self.settings.app_token,
            "size": str(len(content)),
        }
        response = self._multipart_request(
            "/drive/v1/medias/upload_all",
            fields=fields,
            file_field="file",
            file_name=file_name,
            content_type=content_type,
            content=content,
        )
        return response["data"]["file_token"]

    def list_records(self, page_size: int = 100) -> list[dict]:
        query = {"page_size": str(page_size)}
        if self.settings.view_id:
            query["view_id"] = self.settings.view_id
        path = (
            f"/bitable/v1/apps/{self.settings.app_token}"
            f"/tables/{self.settings.table_id}/records?{urlencode(query)}"
        )
        response = self._request("GET", path)
        return response.get("data", {}).get("items", [])

    def _request(self, method: str, path: str, body: dict | None = None, auth: bool = True) -> dict:
        headers = {"Content-Type": "application/json; charset=utf-8"}
        if auth:
            headers["Authorization"] = f"Bearer {self.tenant_access_token()}"
        data = json.dumps(body or {}, ensure_ascii=False).encode("utf-8") if body is not None else None
        request = Request(f"{FEISHU_API}{path}", data=data, headers=headers, method=method)
        with urlopen(request, timeout=30) as response:
            raw = response.read().decode("utf-8")
        parsed = json.loads(raw or "{}")
        if parsed.get("code", 0) != 0:
            raise RuntimeError(f"Feishu API error: {parsed}")
        return parsed

    def _multipart_request(
        self,
        path: str,
        fields: dict,
        file_field: str,
        file_name: str,
        content_type: str,
        content: bytes,
    ) -> dict:
        boundary = f"----xhs-note-mvp-{uuid.uuid4().hex}"
        chunks = []
        for name, value in fields.items():
            chunks.extend(
                [
                    f"--{boundary}\r\n".encode("utf-8"),
                    f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode("utf-8"),
                    str(value).encode("utf-8"),
                    b"\r\n",
                ]
            )
        chunks.extend(
            [
                f"--{boundary}\r\n".encode("utf-8"),
                (
                    f'Content-Disposition: form-data; name="{file_field}"; filename="{file_name}"\r\n'
                    f"Content-Type: {content_type}\r\n\r\n"
                ).encode("utf-8"),
                content,
                b"\r\n",
                f"--{boundary}--\r\n".encode("utf-8"),
            ]
        )
        body = b"".join(chunks)
        request = Request(
            f"{FEISHU_API}{path}",
            data=body,
            headers={
                "Authorization": f"Bearer {self.tenant_access_token()}",
                "Content-Type": f"multipart/form-data; boundary={boundary}",
            },
            method="POST",
        )
        with urlopen(request, timeout=60) as response:
            raw = response.read().decode("utf-8")
        parsed = json.loads(raw or "{}")
        if parsed.get("code", 0) != 0:
            raise RuntimeError(f"Feishu multipart API error: {parsed}")
        return parsed
