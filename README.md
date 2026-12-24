# StroyGen

Качваш чертеж на жилище и получаваш 3D модел, който можеш да обзавеждаш: мебели, декорация, двор.

**Статус:** v0.4, ръчен режим. Чертежите се разчитат от Claude в чата по единния стандарт (`prompts/plan_reader.md`) и се записват като `plans/<id>/plan.json`. Приложението ги визуализира в 3D. Автоматичното разчитане през AI API е заложено в backend-а и се включва с конфигурация, без промени в останалия код.

## Бърз старт

Нужни са Node.js 20+ и Python 3.11+.

```bash
# 3D визуализацията (работи и без backend)
cd frontend
npm install
npm run dev          # http://localhost:5173

# Backend (по желание засега: валидация, API за планове, бъдещ AI слой)
cd backend
python -m venv .venv
.venv\Scripts\activate          # Windows
# source .venv/bin/activate     # Linux / macOS
pip install -r requirements.txt
cp .env.example .env            # в ръчен режим нищо не се попълва
uvicorn app.main:app --reload   # http://localhost:8000/docs
```

## Управление

| | Компютър | Телефон |
|---|---|---|
| Ходене | WASD, Shift за тичане | джойстик |
| Оглеждане | влачене, или „Игрови режим“ | влачене |
| Отвори / включи | E или клик | бутон или докосване |
| Смени модела | F | „Смени“ |
| Летене | V, после Space / C | „Лети“ |
| Отмени / върни | Ctrl+Z / Ctrl+Y | ↶ ↷ |

Промените се пазят в браузъра. За резервно копие: „Свали JSON“.

## City Park Юг

Планът „City Park Юг, Варна“ е двустаен апартамент на 3-ти етаж. Разчетен е от чертеж, а мебелите, цветовете, банята и антрето са направени по снимки на истинския дом (снимките не са в хранилището). „City Park Юг, Варна“ е и околност, която важи за всеки апартамент (Светлина → Околност).
Комплексът, улиците, дърветата, басейнът и градът са по местата си от отворени данни (© OpenStreetMap contributors, Overture Maps, Copernicus Sentinel 2026), а светлината е пресметната с Blender Cycles за сутрин, следобед, залез и нощ. Фасадите са по описание, без снимки. Как се прави: `tools/citypark/README.md`.

## Структура

| Папка | Какво има |
|---|---|
| `schema/` | JSON схемата на плана: единният формат за всичко |
| `prompts/` | Стандартът за разчитане на чертежи (за Claude в чата и за бъдещия AI слой) |
| `plans/` | Разчетените планове, по една папка на имот |
| `catalog/` | Каталогът: артикули (`catalog.json`), материали (`materials.json`), лицензи на моделите (`ATTRIBUTION.md`) |
| `frontend/public/catalog/models/` | Реалистичните 3D модели (`.glb`) |
| `frontend/` | Vite + React + TypeScript + React Three Fiber: 3D редакторът |
| `backend/` | FastAPI: API за планове, валидация, AI адаптери, ключове, отчет на употребата |
| `unreal/` | Импорт на дома в Unreal Engine 5 (пробна версия) |
| `tools/` | Подготовка на модели и `studio_render.py` за фотореалистични снимки с Blender |
| `docs/` | Формат, работен процес, архитектура и пътна карта |

## Как добавяме нов имот (ръчен режим)

1. Пращаш чертежа на Claude в чата.
2. Claude го разчита по `prompts/plan_reader.md` и записва `plans/<id>/plan.json`.
3. `python backend/scripts/validate_plan.py plans/<id>/plan.json` проверява файла.
4. Отваряш приложението и избираш плана от списъка. Можеш и да отвориш `plan.json` от диска с бутона „Отвори файл“.

Подробности: [docs/workflow.md](docs/workflow.md) · [docs/plan-format.md](docs/plan-format.md) · [docs/architecture.md](docs/architecture.md)
