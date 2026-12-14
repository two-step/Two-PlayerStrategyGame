# PuzzleStow · matchlog

| Параметр | Значение |
|---|---|
| Статус | **Актуально** (формат v1, TypeScript + Python, 2026-12-03) |
| Формат | `puzzlestow-match`, `version: 1` |
| Канон | строка A внизу, вход A0 слева внизу, колонки 0–14 слева направо |

`matchlog` — канонический формат и библиотеки для воспроизводимой записи партии PuzzleStow. Один и тот же `MatchRecord` используется в Sandbox, Practice, Rated Play и Dev/Test; запись можно проверить, воспроизвести, вырезать по стороне или диапазону ходов и экспортировать.

## Документы

| Документ | Содержание |
|---|---|
| [`MATCH_FORMAT_V1.md`](./MATCH_FORMAT_V1.md) | specification формата: PS-CJ, `checksum`/`digest`, канон времени, четыре скоупа, инварианты реплея |
| [`puzzlestow-match-v1.schema.json`](./puzzlestow-match-v1.schema.json) | строгая JSON Schema Draft 2020-12 (`additionalProperties: false`) |
| [`examples/`](./examples) | эталонные записи `full`, `self`, `opponent`, `segment` |
| [`API_TS.md`](./API_TS.md) | публичный API TypeScript-библиотеки `src/lib/matchlog/` |
| [`API_PYTHON.md`](./API_PYTHON.md) | публичный API Python-пакета, установка и CLI |
| [`MIGRATION.md`](./MIGRATION.md) | версионирование, правила миграции и совместимость |
| [`EXTENDED.md`](./EXTENDED.md) | redaction, share-коды/ссылки, метрики, diff/merge |

Генератор эталонных примеров: `node --experimental-transform-types scripts/matchlog-fixtures.mjs`.
Общий TS⇄Python корпус: `tests/fixtures/matchlog/parity.json`.

## Быстрый старт · TypeScript

```ts
import { appendMove, createMatch, exportTo, parse, serialize, verify } from './lib/matchlog'

let record = createMatch({ mode: 'sandbox' })
record = appendMove(record, {
  side: 'self',
  fig: 1,
  dots: [[10, 2]],
  timing: {
    requestedAt: '2026-12-03T20:00:00.000+03:00',
    answeredAt: '2026-12-03T20:00:04.200+03:00',
    responseRequestedAt: '2026-12-03T20:00:04.500+03:00',
    responseAnsweredAt: '2026-12-03T20:00:07.300+03:00',
    responseMs: 7000,
    qualification: true,
  },
})

const result = verify(record)          // { ok: true, errors: [] }
const text = serialize(record)         // канонический JSON с отступом 2
const same = parse(text)               // struct + verify по умолчанию
const csv = exportTo(record, 'csv')
```

## Быстрый старт · Python

```bash
PYTHONPATH=packages/matchlog-py python -m puzzlestow_matchlog.cli validate docs/matchlog/examples/full.json
```

```python
from puzzlestow_matchlog import loads, export_to, replay, verify_record

record = loads(open("docs/matchlog/examples/full.json", encoding="utf-8").read())
assert verify_record(record).ok
state = replay(record)                  # cells, used_figures, last_seq
csv = export_to(record, "csv")
```

## Гарантии

- PS-CJ: сортировка ключей, UTF-8, минимальные escape, только safe integers.
- `checksum = sha256(PS-CJ(record без checksum/digest))`; `digest` дополнительно исключает `createdAt`/`updatedAt`.
- Одна и та же логическая запись даёт побайтово одинаковые хэши в TS и Python.
- `responseMs` — сумма двух целочисленных интервалов в миллисекундах.
- `snapshotAfter` — полное состояние контейнера после хода; в вырезках сохраняется без пересчёта.
- Читатель отклоняет неизвестную `version`, дубли ключей JSON и лишние поля вместо «тихого исправления».

## Две записи на партию

У каждого игрока свой контейнер и свой набор из 27 фигур. Поэтому Dev/Test ведёт **два полных `MatchRecord`**: один для вашего контейнера (`side: self`), другой для контейнера движка (`side: opponent`). В каждом `snapshotAfter` — состояние своего контейнера, а уникальность `fig` соблюдается внутри своей записи. Единый журнал и PDF-отчёт показывают обе стороны; кнопка экспорта отдаёт связанный bundle.

`format v1` фиксирует `board.rows: 11`, поэтому для соревновательного контейнера 15×10 каноническая запись честно отключается до появления версии формата с переменным числом рядов.

## Разборы (Reviews)

Загруженную партию (`puzzlestow-match` или `puzzlestow-match-bundle`) можно разобрать на сайте без изменения записи: `parseReviewGameText` → `prepareSandboxRecord` / `preparePracticeRecords` → `buildReviewTimeline` → `reviewFrameState`. Sandbox показывает только свои ходы и меняет историю через «Играть ходами»; Practice показывает обе стороны, а «Продолжить с этого хода» обрезает обе записи через `truncateRecord` и даёт движку ответить заново. Подробности API — в [`API_TS.md`](./API_TS.md) §7.

Полная проверка: `npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build` и `PYTHONPATH=packages/matchlog-py python -m unittest discover -s packages/matchlog-py/tests -v`.
