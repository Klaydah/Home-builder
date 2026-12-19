"""
Дневник на AI употребата (SQLite). Всяко извикване се записва още от първия ден,
за да има данни, когато дойдат лимитите и плащанията.
"""

from __future__ import annotations

import sqlite3
import time
from pathlib import Path

from app.ai.base import Usage

_SCHEMA = """
CREATE TABLE IF NOT EXISTS ai_usage (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    ts            REAL    NOT NULL,
    user_id       TEXT    NOT NULL,
    provider      TEXT    NOT NULL,
    model         TEXT    NOT NULL,
    key_source    TEXT    NOT NULL,   -- app | user
    input_tokens  INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    plan_id       TEXT,
    ok            INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS ix_usage_user_ts ON ai_usage(user_id, ts);
"""


class UsageLedger:
    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with self._conn() as c:
            c.executescript(_SCHEMA)

    def _conn(self) -> sqlite3.Connection:
        return sqlite3.connect(self.path)

    def record(self, user_id: str, usage: Usage, key_source: str, plan_id: str | None = None, ok: bool = True) -> None:
        with self._conn() as c:
            c.execute(
                "INSERT INTO ai_usage (ts, user_id, provider, model, key_source, input_tokens, output_tokens, plan_id, ok) VALUES (?,?,?,?,?,?,?,?,?)",
                (time.time(), user_id, usage.provider, usage.model, key_source, usage.input_tokens, usage.output_tokens, plan_id, int(ok)),
            )

    def app_calls_since(self, user_id: str, days: int = 30) -> int:
        """Колко извиквания е направил потребителят с ключа на приложението за последните N дни."""
        since = time.time() - days * 86400
        with self._conn() as c:
            (n,) = c.execute(
                "SELECT COUNT(*) FROM ai_usage WHERE user_id = ? AND key_source = 'app' AND ts >= ?", (user_id, since)
            ).fetchone()
        return int(n)

    def totals(self, user_id: str | None = None) -> dict[str, int]:
        q = "SELECT COUNT(*), COALESCE(SUM(input_tokens),0), COALESCE(SUM(output_tokens),0) FROM ai_usage"
        args: tuple = ()
        if user_id:
            q += " WHERE user_id = ?"
            args = (user_id,)
        with self._conn() as c:
            calls, tin, tout = c.execute(q, args).fetchone()
        return {"calls": calls, "input_tokens": tin, "output_tokens": tout}
