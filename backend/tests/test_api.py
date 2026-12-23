import copy
import json

import pytest
from fastapi.testclient import TestClient

from app.ai.base import AIUnavailable, QuotaExceeded, Usage
from app.ai.keys import KeyResolver
from app.ai.usage import UsageLedger
from app.config import Settings, get_settings
from app.main import app
from app.plans.validation import validate_plan

client = TestClient(app)
SAMPLE = json.loads((get_settings().plans_dir / "sample-house-01" / "plan.json").read_text(encoding="utf-8"))


def test_sample_plan_is_valid():
    report = validate_plan(SAMPLE)
    assert report.ok, report.errors


def test_unknown_catalog_id_is_rejected():
    bad = copy.deepcopy(SAMPLE)
    bad["levels"][0]["items"][0]["catalog_id"] = "unicorn"
    assert any("unicorn" in e for e in validate_plan(bad).errors)


def test_unknown_material_is_rejected():
    bad = copy.deepcopy(SAMPLE)
    bad["levels"][0]["rooms"][0]["floor_material"] = "lava"
    assert any("lava" in e for e in validate_plan(bad).errors)


def test_other_property_needs_a_word():
    plan = copy.deepcopy(SAMPLE)
    plan["property"] = {"type": "other"}
    assert not validate_plan(plan).ok
    plan["property"] = {"type": "other", "label": "хижа"}
    assert validate_plan(plan).ok


def test_all_bundled_plans_are_valid():
    for path in get_settings().plans_dir.glob("*/plan.json"):
        report = validate_plan(json.loads(path.read_text(encoding="utf-8")))
        assert report.ok, (path, report.errors)


def test_opening_outside_wall_is_rejected():
    bad = copy.deepcopy(SAMPLE)
    bad["levels"][0]["walls"][1]["openings"] = [{"id": "x", "type": "window", "offset": 90, "width": 60, "height": 60}]
    assert any("извън стената" in e for e in validate_plan(bad).errors)


def test_list_and_get_plans():
    assert any(p["id"] == "sample-house-01" for p in client.get("/api/plans").json())
    assert client.get("/api/plans/sample-house-01").json()["name"] == SAMPLE["name"]
    assert client.get("/api/plans/..%2Fsecret").status_code in (400, 404)


def test_read_in_manual_mode_returns_501():
    r = client.post("/api/plans/read", data={"plan_id": "test"}, files={"file": ("p.png", b"\x89PNG", "image/png")})
    assert r.status_code == 501


def test_key_resolver_order(tmp_path):
    settings = Settings(anthropic_api_key="app-key", free_ai_calls_per_month=2, usage_db=tmp_path / "u.db")
    ledger = UsageLedger(settings.usage_db)
    keys = KeyResolver(settings, ledger)

    assert keys.resolve("claude", "u1", "my-key").source == "user"
    assert keys.resolve("claude", "u1").source == "app"
    for _ in range(2):
        ledger.record("u1", Usage(provider="claude", model="m", input_tokens=10, output_tokens=5), "app")
    with pytest.raises(QuotaExceeded):
        keys.resolve("claude", "u1")
    assert keys.resolve("claude", "u1", "my-key").source == "user"  # BYOK работи и след прага
    with pytest.raises(AIUnavailable):
        KeyResolver(Settings(anthropic_api_key="", usage_db=tmp_path / "v.db"), ledger).resolve("claude", "u2")


def test_every_bundled_plan_is_valid():
    for path in get_settings().plans_dir.glob("*/plan.json"):
        report = validate_plan(json.loads(path.read_text(encoding="utf-8")))
        assert report.ok, (path, report.errors)


def test_balcony_and_citypark_are_known():
    plan = copy.deepcopy(SAMPLE)
    plan["property"] = {"type": "apartment", "world": "citypark", "floor": 7}
    plan["levels"][0]["rooms"][0]["type"] = "balcony"
    plan["levels"][0]["items"][0]["on"] = True
    assert validate_plan(plan).ok
