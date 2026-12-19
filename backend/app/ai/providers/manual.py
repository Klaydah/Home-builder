from app.ai.base import AIUnavailable, ApiKey, PlanImage, ReadResult


class ManualReader:
    """
    Текущият режим: без AI извиквания и без разходи.
    Чертежите се разчитат от Claude в чата по prompts/plan_reader.md,
    а готовият plan.json се добавя в plans/ или се качва през POST /api/plans.
    """

    name = "manual"
    needs_key = False

    def read(self, image: PlanImage, key: ApiKey, *, plan_id: str, hints: str = "") -> ReadResult:
        raise AIUnavailable(
            "Ръчен режим: автоматичното разчитане е изключено. "
            "Изпрати чертежа на Claude в чата или включи AI_PROVIDER=claude в backend/.env."
        )
