"""
Адаптер за Anthropic API (Claude). Изключен по подразбиране (AI_PROVIDER=manual).

Включване:
    pip install -r requirements-ai.txt
    AI_PROVIDER=claude и ANTHROPIC_API_KEY=... в backend/.env

Стандартът за разчитане е същият, който Claude ползва ръчно в чата: prompts/plan_reader.md.
"""

from __future__ import annotations

import base64
import json
import re

from app.ai.base import AIUnavailable, ApiKey, PlanImage, ReadResult, Usage
from app.config import get_settings


def _extract_json(text: str) -> dict:
    """Взима JSON обекта от отговора, дори ако моделът го е сложил в ```json блок."""
    fenced = re.search(r"```(?:json)?\s*(\{.*\})\s*```", text, re.S)
    candidate = fenced.group(1) if fenced else text[text.find("{") : text.rfind("}") + 1]
    return json.loads(candidate)


class ClaudeReader:
    name = "claude"
    needs_key = True

    def __init__(self, model: str | None = None) -> None:
        self.model = model or get_settings().anthropic_model

    def read(self, image: PlanImage, key: ApiKey, *, plan_id: str, hints: str = "") -> ReadResult:
        try:
            import anthropic
        except ImportError as exc:  # библиотеката е по избор
            raise AIUnavailable("Липсва пакетът anthropic: pip install -r requirements-ai.txt") from exc

        settings = get_settings()
        system = settings.prompt_path.read_text(encoding="utf-8")
        catalog = settings.catalog_path.read_text(encoding="utf-8")

        block_type = "document" if image.media_type == "application/pdf" else "image"
        source = {"type": "base64", "media_type": image.media_type, "data": base64.b64encode(image.data).decode()}
        user_text = (
            f'Разчети чертежа. Използвай "id": "{plan_id}".\n'
            f"Каталог с позволените catalog_id:\n{catalog}\n"
            + (f"Допълнителни указания от потребителя: {hints}\n" if hints else "")
        )

        client = anthropic.Anthropic(api_key=key.value)
        msg = client.messages.create(
            model=self.model,
            max_tokens=16000,
            system=system,
            messages=[{"role": "user", "content": [{"type": block_type, "source": source}, {"type": "text", "text": user_text}]}],
        )
        text = "".join(getattr(b, "text", "") for b in msg.content)
        usage = Usage(provider=self.name, model=self.model, input_tokens=msg.usage.input_tokens, output_tokens=msg.usage.output_tokens)
        try:
            plan = _extract_json(text)
        except (ValueError, json.JSONDecodeError) as exc:
            raise ValueError("Моделът не върна валиден JSON") from exc
        plan["id"] = plan_id
        plan.setdefault("source", {}).update({"type": "ai", "reader": f"claude-api:{self.model}"})
        return ReadResult(plan=plan, usage=usage, raw_text=text)
