# Test fixtures

| File | What it is | Source |
|---|---|---|
| `monthly-budget.csv` | Raw export of the `Monthly Budget` tab (January 2025, view `Current`). Raw input data | *File → Download → CSV* on the working copy, 2026-12-11 |
| `budget-data.sample.json` | Expected `BudgetData`: what `readBudget_()` must return for that sheet state. 16 categories, 163 items | Derived from the CSV with the rules in `docs/template-structure.md` §9. Every category subtotal matches its `Total …` row in the template |

Conventions in `budget-data.sample.json`:

- `row` values are 1-based row numbers in `Monthly Budget`.
- Empty amount cells (`""`) and accounting-format zeros (`-`) are `0`.
- Labels are trimmed and spelled exactly as in the sheet, typos included (`Jewlery Insurance`).
- `planned` / `actual` of a category are the sum of its items. `subtotal` holds the template's own `Total …` row, used only to validate.
- `type`: `income` (Person 1, Person 2, Other Income), `savings` (Savings, Debt Repayment) or `expense` (the rest).

If the template changes, re-export the CSV and update both files together.
