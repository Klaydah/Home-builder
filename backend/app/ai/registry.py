"""
Регистър на AI доставчиците. Нов доставчик (GPT, Gemini…):
  1. app/ai/providers/<име>.py с клас, който имплементира PlanReader;
  2. ред в PROVIDERS по-долу.
Нищо друго в кода не се променя.
"""

from typing import Callable

from app.ai.base import AIUnavailable, PlanReader
from app.ai.providers.claude import ClaudeReader
from app.ai.providers.manual import ManualReader

PROVIDERS: dict[str, Callable[[], PlanReader]] = {
    "manual": ManualReader,
    "claude": ClaudeReader,
    # "openai": OpenAIReader,
    # "gemini": GeminiReader,
}

LABELS = {"manual": "Ръчно (Claude в чата)", "claude": "Claude (Anthropic API)", "openai": "ChatGPT (OpenAI API)", "gemini": "Gemini (Google API)"}


def available() -> list[dict[str, str]]:
    return [{"id": k, "name": LABELS.get(k, k)} for k in PROVIDERS]


def get_reader(name: str) -> PlanReader:
    factory = PROVIDERS.get(name)
    if factory is None:
        raise AIUnavailable(f"Непознат AI доставчик: {name}")
    return factory()
