"""Общият интерфейс за всички AI доставчици, които разчитат чертежи."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol


class AIUnavailable(Exception):
    """Доставчикът не е наличен (ръчен режим, липсващ ключ, липсваща библиотека)."""


class QuotaExceeded(Exception):
    """Безплатният праг е изчерпан и потребителят няма собствен ключ."""


@dataclass
class ApiKey:
    value: str
    source: str  # "app" = ключът на приложението, "user" = собствен ключ на потребителя (BYOK)


@dataclass
class PlanImage:
    data: bytes
    media_type: str  # image/png, image/jpeg, image/webp, application/pdf
    filename: str = ""


@dataclass
class Usage:
    provider: str
    model: str
    input_tokens: int = 0
    output_tokens: int = 0


@dataclass
class ReadResult:
    plan: dict[str, Any]
    usage: Usage
    raw_text: str = ""
    notes: list[str] = field(default_factory=list)


class PlanReader(Protocol):
    """
    Всеки доставчик (Claude, GPT, Gemini…) имплементира този интерфейс
    и връща plan.json по schema/plan.schema.json.
    """

    name: str

    def read(self, image: PlanImage, key: ApiKey, *, plan_id: str, hints: str = "") -> ReadResult: ...
