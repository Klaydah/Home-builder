"""StroyGen API. Стартиране: uvicorn app.main:app --reload (от папка backend)."""

from __future__ import annotations

import json
import re
from typing import Any

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from app.ai.base import AIUnavailable, ApiKey, PlanImage, QuotaExceeded, Usage
from app.ai.keys import KeyResolver
from app.ai.registry import available, get_reader
from app.ai.usage import UsageLedger
from app.config import Settings, get_settings
from app.plans.repository import FilePlanRepository
from app.plans.validation import validate_plan

app = FastAPI(title="StroyGen API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

ALLOWED_MEDIA = {"image/png", "image/jpeg", "image/webp", "application/pdf"}
MAX_UPLOAD = 15 * 1024 * 1024


def repo(settings: Settings = Depends(get_settings)) -> FilePlanRepository:
    return FilePlanRepository(settings.plans_dir)


def ledger(settings: Settings = Depends(get_settings)) -> UsageLedger:
    return UsageLedger(settings.usage_db)


def current_user(x_user_id: str | None = Header(default=None)) -> str:
    """v0.1 няма акаунти: всичко е на локалния потребител. v0.7: истинска автентикация."""
    return x_user_id or "local"


@app.get("/api/health")
def health(settings: Settings = Depends(get_settings)) -> dict[str, Any]:
    return {"status": "ok", "ai_provider": settings.ai_provider}


@app.get("/api/catalog")
def get_catalog(settings: Settings = Depends(get_settings)) -> dict[str, Any]:
    return json.loads(settings.catalog_path.read_text(encoding="utf-8"))


@app.get("/api/plans")
def list_plans(r: FilePlanRepository = Depends(repo)) -> list[dict[str, str]]:
    return r.list()


@app.get("/api/plans/{plan_id}")
def get_plan(plan_id: str, r: FilePlanRepository = Depends(repo)) -> dict[str, Any]:
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", plan_id):
        raise HTTPException(400, "Невалидно id")
    plan = r.get(plan_id)
    if plan is None:
        raise HTTPException(404, "Няма такъв план")
    return plan


@app.post("/api/plans/validate")
def validate(plan: dict[str, Any]) -> dict[str, Any]:
    return validate_plan(plan).as_dict()


@app.post("/api/plans")
def save_plan(plan: dict[str, Any], r: FilePlanRepository = Depends(repo)) -> dict[str, Any]:
    report = validate_plan(plan)
    if not report.ok:
        raise HTTPException(422, report.as_dict())
    r.save(plan)
    return {"saved": plan["id"], **report.as_dict()}


@app.get("/api/ai/providers")
def ai_providers(settings: Settings = Depends(get_settings)) -> dict[str, Any]:
    return {"active": settings.ai_provider, "providers": available()}


@app.post("/api/plans/read")
async def read_plan(
    file: UploadFile = File(...),
    plan_id: str = Form(...),
    hints: str = Form(""),
    provider: str | None = Form(None),
    x_user_api_key: str | None = Header(default=None),
    user_id: str = Depends(current_user),
    settings: Settings = Depends(get_settings),
    usage_ledger: UsageLedger = Depends(ledger),
) -> dict[str, Any]:
    """
    Чертеж → plan.json чрез избрания AI доставчик.
    Собствен ключ (BYOK) се подава в хедъра X-User-Api-Key и никога не се записва.
    Резултатът е чернова: връща се с доклад от валидацията и не се записва автоматично.
    """
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", plan_id):
        raise HTTPException(400, "plan_id: само малки латински букви, цифри и тире")
    if file.content_type not in ALLOWED_MEDIA:
        raise HTTPException(415, f"Неподдържан формат: {file.content_type}")
    data = await file.read()
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "Файлът е над 15 MB")

    name = provider or settings.ai_provider
    try:
        reader = get_reader(name)
        key = (
            KeyResolver(settings, usage_ledger).resolve(name, user_id, x_user_api_key)
            if getattr(reader, "needs_key", True)
            else ApiKey(value="", source="app")
        )
        result = reader.read(PlanImage(data=data, media_type=file.content_type, filename=file.filename or ""), key, plan_id=plan_id, hints=hints)
    except AIUnavailable as exc:
        raise HTTPException(501, str(exc)) from exc
    except QuotaExceeded as exc:
        raise HTTPException(402, str(exc)) from exc
    except ValueError as exc:
        usage_ledger.record(user_id, Usage(provider=name, model=getattr(reader, "model", name)), key.source, plan_id, ok=False)
        raise HTTPException(502, str(exc)) from exc

    usage_ledger.record(user_id, result.usage, key.source, plan_id)
    return {"plan": result.plan, "validation": validate_plan(result.plan).as_dict(), "usage": result.usage.__dict__}
