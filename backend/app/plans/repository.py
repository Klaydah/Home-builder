"""
Хранилище на плановете. v0.1: файлове в plans/<id>/plan.json.
По-късно същият интерфейс може да пише в база (PostgreSQL) и обектно хранилище (S3/MinIO).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Protocol

from app.plans.migrations import upgrade


class PlanRepository(Protocol):
    def list(self) -> list[dict[str, str]]: ...
    def get(self, plan_id: str) -> dict[str, Any] | None: ...
    def save(self, plan: dict[str, Any]) -> None: ...


class FilePlanRepository:
    def __init__(self, root: Path) -> None:
        self.root = root

    def _path(self, plan_id: str) -> Path:
        # id-тата са ограничени от схемата до [a-z0-9-], така че няма как да излязат от папката
        return self.root / plan_id / "plan.json"

    def list(self) -> list[dict[str, str]]:
        out = []
        for p in sorted(self.root.glob("*/plan.json")):
            data = json.loads(p.read_text(encoding="utf-8"))
            out.append({"id": data["id"], "name": data["name"], "schema_version": data["schema_version"]})
        return out

    def get(self, plan_id: str) -> dict[str, Any] | None:
        path = self._path(plan_id)
        if not path.is_file():
            return None
        return upgrade(json.loads(path.read_text(encoding="utf-8")))

    def save(self, plan: dict[str, Any]) -> None:
        path = self._path(plan["id"])
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(plan, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
