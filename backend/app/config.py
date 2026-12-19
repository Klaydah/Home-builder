from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Настройки от backend/.env (виж .env.example)."""

    model_config = SettingsConfigDict(env_file=Path(__file__).resolve().parents[1] / ".env", extra="ignore")

    plans_dir: Path = REPO_ROOT / "plans"
    catalog_path: Path = REPO_ROOT / "catalog" / "catalog.json"
    schema_path: Path = REPO_ROOT / "schema" / "plan.schema.json"
    prompt_path: Path = REPO_ROOT / "prompts" / "plan_reader.md"

    ai_provider: str = "manual"
    anthropic_api_key: str = ""
    anthropic_model: str = "claude-sonnet-5-5"
    free_ai_calls_per_month: int = 5
    usage_db: Path = Path(__file__).resolve().parents[1] / "data" / "usage.sqlite3"

    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
