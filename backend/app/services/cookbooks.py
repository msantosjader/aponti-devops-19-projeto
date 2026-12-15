import json
from pathlib import Path
from string import Template
from typing import Any

from app.core.config import settings


def _load_manifest(cookbook_dir: Path) -> dict[str, Any]:
    manifest_path = cookbook_dir / "manifest.json"
    return json.loads(manifest_path.read_text(encoding="utf-8"))


def list_cookbooks() -> list[dict[str, Any]]:
    """Lista todos os cookbooks válidos encontrados em backend/cookbooks."""
    if not settings.cookbooks_dir.exists():
        return []

    items: list[dict[str, Any]] = []
    for entry in sorted(settings.cookbooks_dir.iterdir()):
        if entry.is_dir() and (entry / "manifest.json").is_file():
            items.append(_load_manifest(entry))
    return items


def get_cookbook(cookbook_id: str) -> dict[str, Any] | None:
    """Retorna o manifest de um cookbook pelo ID ou None se não existir."""
    # Impede path traversal exigindo correspondência exata com diretório existente.
    for entry in list_cookbooks():
        if entry["id"] == cookbook_id:
            return entry
    return None


def render_cookbook(
    cookbook_id: str,
    *,
    app_name: str,
    repo_full_name: str,
    branch: str,
    port: int | None = None,
    healthcheck_path: str | None = None,
    runtime_version: str | None = None,
    image_tag: str = "latest",
) -> list[dict[str, str]] | None:
    """Renderiza os templates de um cookbook usando string.Template (sem SSTI)."""
    manifest = get_cookbook(cookbook_id)
    if manifest is None:
        return None

    cookbook_dir = settings.cookbooks_dir / manifest["id"]
    context = {
        "app_name": app_name,
        "repo_full_name": repo_full_name,
        "branch": branch,
        "port": str(port or manifest["default_port"]),
        "healthcheck_path": healthcheck_path or manifest["default_healthcheck_path"],
        "runtime_version": runtime_version or manifest["default_runtime_version"],
        "image_tag": image_tag,
    }

    rendered: list[dict[str, str]] = []
    for file_def in manifest["files"]:
        template_path = cookbook_dir / file_def["template"]
        raw = template_path.read_text(encoding="utf-8")
        content = Template(raw).safe_substitute(context)
        rendered.append(
            {
                "output": file_def["output"],
                "purpose": file_def["purpose"],
                "content": content,
            }
        )
    return rendered
