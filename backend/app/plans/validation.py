"""Валидация на plan.json: първо JSON схемата, после геометрични и смислови проверки."""

from __future__ import annotations

import json
import math
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator

from app.config import get_settings


@dataclass
class ValidationReport:
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not self.errors

    def as_dict(self) -> dict[str, Any]:
        return {"ok": self.ok, "errors": self.errors, "warnings": self.warnings}


@lru_cache
def _schema_validator(path: Path) -> Draft202012Validator:
    return Draft202012Validator(json.loads(path.read_text(encoding="utf-8")))


@lru_cache
def _material_ids(path: Path) -> frozenset[str]:
    data = json.loads(path.read_text(encoding="utf-8"))
    return frozenset([m["id"] for m in data["materials"]] + list(data.get("aliases", {})))


@lru_cache
def _catalog_ids(path: Path) -> frozenset[str]:
    data = json.loads(path.read_text(encoding="utf-8"))
    ids = {i["id"] for i in data["items"]}
    for extra in sorted(path.parent.glob("local/*.json")):  # лични модели, извън git
        ids |= {i["id"] for i in json.loads(extra.read_text(encoding="utf-8")).get("items", [])}
    return frozenset(ids)


def _polygon_area_m2(poly: list[list[float]]) -> float:
    s = 0.0
    for i, (x1, y1) in enumerate(poly):
        x2, y2 = poly[(i + 1) % len(poly)]
        s += x1 * y2 - x2 * y1
    return abs(s) / 2 / 10_000


def validate_plan(plan: dict[str, Any]) -> ValidationReport:
    settings = get_settings()
    report = ValidationReport()

    for err in sorted(_schema_validator(settings.schema_path).iter_errors(plan), key=lambda e: list(e.path)):
        where = "/".join(str(p) for p in err.path) or "(корен)"
        report.errors.append(f"схема: {where}: {err.message}")
    if report.errors:
        return report  # геометричните проверки предполагат валидна структура

    catalog = _catalog_ids(settings.catalog_path)
    materials = _material_ids(settings.catalog_path.with_name("materials.json"))

    def check_material(mid: str | None, where: str) -> None:
        if mid and mid not in materials:
            report.errors.append(f"{where}: непознат материал '{mid}'")

    def check_items(items: list[dict[str, Any]], where: str) -> None:
        for it in items:
            if it["catalog_id"] not in catalog:
                report.errors.append(f"{where}/{it['id']}: непознат catalog_id '{it['catalog_id']}'")
            for slot, mid in it.get("materials", {}).items():
                check_material(mid, f"{where}/{it['id']}/{slot}")

    for lvl in plan["levels"]:
        ids: set[str] = set()
        for w in lvl["walls"]:
            if w["id"] in ids:
                report.errors.append(f"{lvl['id']}: повтарящо се id на стена '{w['id']}'")
            ids.add(w["id"])
            length = math.dist(w["start"], w["end"])
            if length < 1:
                report.errors.append(f"{lvl['id']}/{w['id']}: стената е с нулева дължина")
                continue
            height = w.get("height", lvl["ceiling_height"])
            spans = sorted((o["offset"], o["offset"] + o["width"], o["id"]) for o in w.get("openings", []))
            for s, e, oid in spans:
                if e > length + 0.5:
                    report.errors.append(f"{lvl['id']}/{w['id']}/{oid}: отворът излиза извън стената ({e:.0f} > {length:.0f} cm)")
            for (s1, e1, a), (s2, _e2, b) in zip(spans, spans[1:]):
                if s2 < e1 - 0.5:
                    report.errors.append(f"{lvl['id']}/{w['id']}: отворите {a} и {b} се застъпват")
            for o in w.get("openings", []):
                if o.get("sill", 0) + o["height"] > height + 0.5:
                    report.warnings.append(f"{lvl['id']}/{w['id']}/{o['id']}: отворът е по-висок от стената")

        for r in lvl["rooms"]:
            check_material(r.get("floor_material"), f"{lvl['id']}/{r['id']}")
            area_model = _polygon_area_m2(r["polygon"])
            area_plan = r.get("area_plan_m2")
            if area_plan:
                diff = abs(area_model - area_plan) / area_plan
                if diff > 0.25:
                    report.warnings.append(
                        f"{lvl['id']}/{r['id']}: площта по модела {area_model:.1f} m² се разминава с чертежа "
                        f"{area_plan:.1f} m² с {diff:.0%} (по осите на стените е нормално да е малко повече)"
                    )
        check_items(lvl.get("items", []), lvl["id"])

    if site := plan.get("site"):
        check_items(site.get("items", []), "site")
        for s in site.get("surfaces", []):
            check_material(s.get("material"), f"site/{s['id']}")

    return report


def validate_file(path: Path) -> ValidationReport:
    return validate_plan(json.loads(path.read_text(encoding="utf-8")))
