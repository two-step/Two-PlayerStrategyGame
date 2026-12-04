# PuzzleStow · matchlog API (Python)

| Параметр | Значение |
|---|---|
| Расположение | `packages/matchlog-py/` |
| Пакет | `puzzlestow_matchlog` (Python ≥ 3.11), version `1.0.0` |
| Установка | `pip install -e packages/matchlog-py` или `PYTHONPATH=packages/matchlog-py` |
| CLI | `puzzlestow-matchlog`, либо `python -m puzzlestow_matchlog.cli` |
| Формат | `puzzlestow-match` v1, см. [`MATCH_FORMAT_V1.md`](./MATCH_FORMAT_V1.md) |

## 1. Установка и запуск

```bash
pip install -e packages/matchlog-py
puzzlestow-matchlog validate docs/matchlog/examples/full.json
```

Без установки:

```bash
PYTHONPATH=packages/matchlog-py python -m puzzlestow_matchlog.cli validate docs/matchlog/examples/full.json
PYTHONPATH=packages/matchlog-py python -m unittest discover -s packages/matchlog-py/tests -v
```

## 2. Публичный API

`model.py` описывает форму записи dataclass-классами (`MatchRecord`, `MatchMove`, `MoveTiming`, `MoveResult`, `ReplayResult`, `Snapshot`, `VerifyResult`). Функции ядра работают с обычными `dict`, чтобы сохранить побайтовое совпадение с JSON и TS-библиотекой; dataclass-классы нужны для типизации и документации формы.

| Функция | Назначение |
|---|---|
| `loads(text, verify=True) -> dict` | разбор JSON с отказом от дублей ключей; по умолчанию сразу проверяет запись |
| `dumps(record, indent=2, trailing_newline=True) -> str` | сериализация в JSON (ensure_ascii=False) |
| `canonicalize(value) -> str` | PS-CJ: сортировка ключей, UTF-8, минимальные escape, только safe integers |
| `sha256_hex(value)`, `sha256_label(value)` | хэширование; `sha256_label` возвращает `sha256:<hex>` |
| `base_of(record)`, `digest_base_of(record)`, `finalize(record)` | bases для `checksum`/`digest` и пересчёт обеих меток |
| `canonical_response_ms(timing) -> int` | точная сумма двух интервалов в целых миллисекундах; сверяет `responseMs` |
| `replay(record) -> ReplayResult` | реплей с проверкой нотации, `cells`, правил и `snapshotAfter`; `cells`, `used_figures`, `last_seq` |
| `verify_record(record, source_record=None) -> VerifyResult` | структура, хэши, figureSet hash, канон времени, реплей `full`, сверка `source` для вырезок |
| `slice_record(record, scope, from_seq=None, to_seq=None, updated_at=None) -> dict` | вырезать `full`/`self`/`opponent`/`segment`; `updated_at` фиксирует метку для parity-тестов |
| `take_snapshot(record, seq=None) -> Snapshot` | контрольная точка (`seq`, `cells`) |
| `apply_snapshot(record, snapshot) -> dict` | `segment` после контрольной точки; сверяет cells |
| `export_to(record, format) -> str` | `json` / `csv` / `markdown` / `html` / `notation` |
| `migrate(record) -> dict` | проверить v1 и пересчитать хэши; неизвестную версию отклонить |
| `diff(left, right) -> dict` | `same`, `checksumLeft/Right`, `addedSeq`, `removedSeq`, `changedSeq` |
| `validate_record(value, errors) -> bool` | строгая структурная проверка v1 |
| `FIGURES_V1`, `FIGURE_BY_ID`, `FIGURE_SET_ID`, `figure_set_hash()` | канонические 27 фигур и их хэш |

Расширенные возможности (#44, подробности — [`EXTENDED.md`](./EXTENDED.md)): `redact`, `share_code`, `parse_share_code`, `share_link`, `parse_share_link`, `metrics`, `diff`, `merge`.

Время разбирается в **точные целые миллисекунды** (разница `datetime` относительно epoch), без плавающей арифметики: канон «только safe integers» не зависит от округления.

## 3. CLI

| Команда | Результат | Код возврата |
|---|---|---|
| `validate <record.json>` | `{"ok": true/false, "errors": [...]}` | 0 — валидна, 1 — ошибки проверки |
| `replay <record.json>` | `lastSeq`, `usedFigures`, `cells` | 0 — реплей прошёл |
| `slice <record.json> <scope> [--from N] [--to N]` | полная JSON-вырезка в stdout | 0 — успех |
| `export <record.json> <format>` | `json`/`csv`/`markdown`/`html`/`notation` в stdout | 0 — успех |
| `diff <left.json> <right.json>` | объект различий | 0 — одинаковы, 1 — отличаются |
| `redact <record.json> [--keep-opponent] [--keep-id] [--updated-at STAMP]` | публикуемая запись в stdout | 0 — успех |
| `share <record.json> [--gzip]` | `psm1.`-код или `psg1.`-ссылка | 0 — успех |
| `metrics <record.json>` | агрегированные метрики | 0 — успех |
| `merge <left.json> <right.json> [--strategy error|left|right] [--updated-at STAMP]` | объединённая запись | 0 — успех, 2 — конфликт/ошибка |

Ошибка ввода/чтения — код 2 и сообщение в stderr. `segment` требует и `--from`, и `--to`.

Примеры:

```bash
puzzlestow-matchlog replay docs/matchlog/examples/full.json
puzzlestow-matchlog slice docs/matchlog/examples/full.json self
puzzlestow-matchlog slice docs/matchlog/examples/full.json segment --from 2 --to 3
puzzlestow-matchlog export docs/matchlog/examples/full.json notation
puzzlestow-matchlog diff docs/matchlog/examples/full.json docs/matchlog/examples/self.json
```

## 4. Типовой сценарий

```python
from puzzlestow_matchlog import (
    dumps, export_to, loads, replay, slice_record, take_snapshot, verify_record,
)

record = loads(open("docs/matchlog/examples/full.json", encoding="utf-8").read())
assert verify_record(record).ok

state = replay(record)                       # state.cells, state.used_figures
opponent = slice_record(record, "opponent")  # source ссылается на полную запись
tail = slice_record(record, "segment", 2, 3)
snapshot = take_snapshot(record, 2)
csv = export_to(record, "csv")
text = dumps(record)
```

## 5. Parity с TypeScript

`tests/fixtures/matchlog/parity.json` содержит эталонные значения, сгенерированные Python-реализацией при фиксированном `updatedAt`. Тесты `tests/unit/matchlog.parity.test.ts` (6) и `packages/matchlog-py/tests/test_parity.py` (7) сравнивают канонический JSON, хэши четырёх примеров, результат реплея, вырезки и экспорты. `pytest` не требуется — используется stdlib `unittest`.
