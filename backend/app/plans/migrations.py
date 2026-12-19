"""
Миграции между версии на схемата.

Когато дойде schema 1.1/2.0: добави функция `_from_1_0` и я впиши в MIGRATIONS.
Стари планове тогава се отварят автоматично, без ръчна редакция.
"""

from typing import Any, Callable

CURRENT_VERSION = "1.0"

MIGRATIONS: dict[str, Callable[[dict[str, Any]], dict[str, Any]]] = {
    # "1.0": _from_1_0,   # → "1.1"
}


def upgrade(plan: dict[str, Any]) -> dict[str, Any]:
    version = plan.get("schema_version")
    while version != CURRENT_VERSION:
        step = MIGRATIONS.get(str(version))
        if step is None:
            raise ValueError(f"Няма миграция от schema_version {version!r} към {CURRENT_VERSION}")
        plan = step(plan)
        version = plan.get("schema_version")
    return plan
