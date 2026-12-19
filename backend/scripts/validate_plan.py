"""
Проверка на plan.json от командния ред.

    python backend/scripts/validate_plan.py plans/sample-house-01/plan.json
    python backend/scripts/validate_plan.py            # всички планове в plans/
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import get_settings  # noqa: E402
from app.plans.validation import validate_file  # noqa: E402


def main(argv: list[str]) -> int:
    paths = [Path(a) for a in argv] or sorted(get_settings().plans_dir.glob("*/plan.json"))
    failed = 0
    for path in paths:
        report = validate_file(path)
        print(f"{'OK  ' if report.ok else 'FAIL'} {path}")
        for e in report.errors:
            print(f"  ✗ {e}")
        for w in report.warnings:
            print(f"  ! {w}")
        failed += not report.ok
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
