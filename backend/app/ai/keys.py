"""
Чий API ключ ползваме за дадено извикване.

Ред на приоритет:
  1. Собственият ключ на потребителя (BYOK): разходът е негов, без лимит от наша страна.
  2. Ключът на приложението, докато потребителят е под безплатния праг.
  3. Отказ (QuotaExceeded): потребителят трябва да въведе ключ или да мине на платен план.

Платеният план (v0.7) ще се добави тук като още едно условие, без промени другаде.
"""

from __future__ import annotations

from app.ai.base import AIUnavailable, ApiKey, QuotaExceeded
from app.ai.usage import UsageLedger
from app.config import Settings


class KeyResolver:
    def __init__(self, settings: Settings, ledger: UsageLedger) -> None:
        self.settings = settings
        self.ledger = ledger

    def app_key_for(self, provider: str) -> str:
        if provider == "claude":
            return self.settings.anthropic_api_key
        # "openai": self.settings.openai_api_key, "gemini": ...
        return ""

    def resolve(self, provider: str, user_id: str, user_key: str | None = None) -> ApiKey:
        if user_key:
            return ApiKey(value=user_key, source="user")
        app_key = self.app_key_for(provider)
        if not app_key:
            raise AIUnavailable(f"Няма конфигуриран API ключ за {provider}. Добави го в backend/.env или въведи собствен.")
        used = self.ledger.app_calls_since(user_id, days=30)
        if used >= self.settings.free_ai_calls_per_month:
            raise QuotaExceeded(
                f"Безплатният праг ({self.settings.free_ai_calls_per_month} разчитания за 30 дни) е изчерпан. "
                "Въведи собствен API ключ или избери платен план."
            )
        return ApiKey(value=app_key, source="app")
