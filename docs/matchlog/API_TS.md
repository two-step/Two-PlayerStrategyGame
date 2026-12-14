# PuzzleStow · matchlog API (TypeScript)

| Параметр | Значение |
|---|---|
| Расположение | `src/lib/matchlog/` |
| Точка входа | `import { … } from './lib/matchlog'` (баррель `index.ts`) |
| Зависимости | только стандартные API JS; собственный синхронный SHA-256, без `crypto.subtle` |
| Формат | `puzzlestow-match` v1, см. [`MATCH_FORMAT_V1.md`](./MATCH_FORMAT_V1.md) |

## 1. Публичные функции

| Функция | Сигнатура | Назначение |
|---|---|---|
| `createMatch` | `(meta?: CreateMatchMeta) => MatchRecord` | пустая запись `scope: full` с каноническими хэшами; по умолчанию `mode: 'sandbox'` |
| `appendMove` | `(record, input: MoveInput, options?: ReplayOptions) => MatchRecord` | добавить ход: вычислить нотацию/`cells`/`result`, проверить правилами, пересчитать `updatedAt`, `checksum`, `digest` |
| `parse` | `(text: string, options?: ParseOptions) => MatchRecord` | разбор JSON с отказом от дублей ключей; по умолчанию сразу `verify()` |
| `serialize` | `(record, options?: SerializeOptions) => string` | JSON с отступом (по умолчанию 2) и завершающим `\n` |
| `replay` | `(record, options?: ReplayOptions) => ReplayResult` | прогон через `checkPlacement`: `cells`, `usedFigures`, `lastSeq`; проверка `newDead`, `sealsExit`, `snapshotAfter` |
| `slice` | `(record, scope, range?, options?: SliceOptions) => MatchRecord` | вырезать `full` / `self` / `opponent` / `segment`; исходные `seq` и `snapshotAfter` сохраняются |
| `verify` | `(record, options?: VerifyOptions) => VerifyResult` | структура, `checksum`/`digest`, figureSet hash, канон времени, полный реплей `full`, проверка `source` для вырезок |
| `takeSnapshot` | `(record, seq?) => Snapshot` | контрольная точка: номер хода и массив занятых клеток после него |
| `applySnapshot` | `(record, snapshot) => MatchRecord` | вернуть `segment` с ходами после контрольной точки; сверяет cells с записью |
| `exportTo` | `(record, format: ExportFormat) => string` | `json` / `csv` / `markdown` / `html` / `notation` (PGN-like) |
| `migrate` | `(record) => MatchRecord` | проверить v1 и нормализовать хэши; неизвестную версию отклонить (см. [`MIGRATION.md`](./MIGRATION.md)) |

Дополнительные экспорты:

| Имя | Назначение |
|---|---|
| `canonicalize(value)` | PS-CJ: отсортированные ключи, UTF-8, минимальные escape |
| `sha256Hex(bytes)`, `digestHex(value)`, `sha256Label(value)` | хэширование; `sha256Label` возвращает `sha256:<hex>` |
| `FIGURES_V1`, `FIGURE_SET_ID`, `figureById(id)`, `figureSetHash(figures?)` | канонические 27 фигур и их хэш |
| `validateRecord(value, errors?)` | строгая проверка структуры v1 |
| `assertNoDuplicateKeys(text)` | проверка текста JSON на повторяющиеся ключи |

Расширенные возможности (#44, подробности — [`EXTENDED.md`](./EXTENDED.md)): `redact(record, options)`, `shareCode(record)`, `parseShareCode(code)`, `shareLink(record)` / `parseShareLink(link)` (async, gzip), `metrics(record)`, `diff(left, right)`, `merge(left, right, options)`.

## 2. Параметры

```ts
interface CreateMatchMeta {
  id?: string
  createdAt?: string
  mode?: 'sandbox' | 'practice' | 'rated'
  figureSet?: FigureSetInfo
  scope?: Scope
}

interface ReplayOptions {
  figures?: readonly FigureDefinition[]
  /** Skip the engine legality check (structural replay only). */
  structuralOnly?: boolean
}

interface VerifyOptions extends ReplayOptions {
  skipReplay?: boolean
  sourceRecord?: MatchRecord
}

interface SerializeOptions { indent?: number | string; trailingNewline?: boolean }
interface ParseOptions { verify?: boolean }
interface SliceOptions { updatedAt?: string }
```

`SliceOptions.updatedAt` существует только для детерминизма кросс-языковых parity-тестов: при обычном использовании поле не передаётся и `slice()` ставит текущее время.

## 3. Типы данных

`Side = 'self' | 'opponent'`; `Scope = 'full' | 'self' | 'opponent' | 'segment'`; `Cell = [number, number]` — `[row, col]`, где `0` = строка A / колонка 0.

`MatchRecord` содержит `format`, `version`, `id`, `createdAt`, `updatedAt`, `board`, `figureSet`, `scope`, опциональные `scopeFilter`/`source`, `moves`, `checksum`, `digest`. `MatchMove` содержит `seq`, `side`, `fig`, `notation`, `dots`, `cells`, `result`, `timing`, `snapshotAfter`. `MoveInput` — то же, но `notation`/`cells`/`result` необязательны и вычисляются библиотекой при `appendMove`.

`VerifyResult = { ok: boolean; errors: string[] }`; `ReplayResult = { cells: Set<string>; usedFigures: Set<number>; lastSeq: number }`; `Snapshot = { seq: number; cells: string[] }`.

## 4. Типовые сценарии

### Запись хода

```ts
let record = createMatch({ mode: 'rated' })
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
if (!verify(record).ok) throw new Error('matchlog: verification failed')
```

### Вырезка и проверка связи с полной записью

```ts
const opponentView = slice(full, 'opponent')
const result = verify(opponentView, { sourceRecord: full })
```

`segment` требует `range.from` и `range.to`.

### Восстановление после контрольной точки

```ts
const snapshot = takeSnapshot(full, 2)
const tail = applySnapshot(full, snapshot)   // segment с 3-го хода
```

### Экспорт

```ts
exportTo(record, 'json')       // то же, что serialize(record)
exportTo(record, 'csv')        // seq,side,fig,notation,responseMs,ok,newDead,sealsExit
exportTo(record, 'markdown')
exportTo(record, 'html')
exportTo(record, 'notation')   // 1. W 05B9C10 {fig:5 response:…ms}
```

## 5. Ошибки и строгость

- `parse()` и `appendMove()` бросают `Error` с префиксом `matchlog.`; `verify()` возвращает `ok: false` и список ошибок, не изменяя запись.
- Неизвестные поля, дубли ключей JSON, неверный формат хэша/метки времени, неверная сумма `responseMs` и несовпадение реплея — жёсткие ошибки.
- `replay({ structuralOnly: true })` пропускает проверку правил, но оставляет структурные проверки; использовать только для диагностики повреждённых записей.
- `verify(..., { skipReplay: true })` пропускает реплей; обычная проверка его выполняет.

## 6. Файлы (браузер)

```ts
import { saveRecordToFile, loadRecordFromFile, suggestedFileName } from './lib/matchlog'

const saved = await saveRecordToFile(record)      // Save As: имя и папка выбираются на диске
if (saved.status === 'saved') console.log(saved.fileName)

const loaded = await loadRecordFromFile()         // выбор файла + строгая проверка v1
if (loaded.status === 'loaded') replay(loaded.record!)
```

- `suggestedFileName(record)` → `puzzlestow-match-20261204-1257-1a2b3c4d.json` (дата создания + префикс `id`).
- `saveRecordToFile` пишет `serialize(record)` через File System Access API (`showSaveFilePicker`); если API недоступен — обычное скачивание с тем же именем и содержимым. Отмена диалога возвращает `{ status: 'cancelled' }` и не считается ошибкой.
- `loadRecordFromFile` читает выбранный `.json` и прогоняет `parse()` (структура, `checksum`, реплей); файл чужого формата бросает `matchlog.parse: invalid record`.

## 7. «Разборы» (review helpers)

```ts
import {
  buildReviewTimeline, loadTextFromFile, parseReviewGameText, preparePracticeRecords,
  prepareSandboxRecord, reviewCanContinue, reviewFrameState, truncateRecord,
} from './lib/matchlog'

const file = await loadTextFromFile()                 // сырой текст выбранного файла
if (file.status === 'loaded') {
  const game = parseReviewGameText(file.text!)        // `puzzlestow-match` или `puzzlestow-match-bundle` v1
  const { self, opponent } = preparePracticeRecords(game) // bundle целиком; одиночная self-запись → пустой opponent
  const timeline = buildReviewTimeline(self, opponent)    // обе записи в одном хронологическом порядке по `timing.answeredAt`
  const frame = reviewFrameState(timeline, 2)             // состояние после первых двух ходов таймлайна
  if (reviewCanContinue(timeline, 2, 11)) {
    const selfPrefix = truncateRecord(self, timeline.slice(0, 2).filter((m) => m.side === 'self').length)
    // selfPrefix — валидная `full`-запись с пересчитанными хэшами; appendMove продолжает её с seq = 3
  }
}
```

- `parseReviewGameText(text)` — принимает одиночную запись (`kind: 'record'`) или bundle (`kind: 'bundle'`, `version: 1`, `boardRows: 11`, обе записи `scope: 'full'`); чужой JSON бросает `not a PuzzleStow game file`.
- `prepareSandboxRecord(game)` — только свои ходы: из bundle берётся `self`, запись с ходами `side: 'opponent'` отклоняется (`Sandbox review shows your own moves only`), `self`-вырезка повышается до `full` с пересчётом хэшей и полным реплеем.
- `preparePracticeRecords(game)` — обе стороны для Practice: bundle как есть, одиночная своя запись дополняется пустой записью соперника с тем же `id`/`createdAt`.
- `buildReviewTimeline(self, opponent)` — единый таймлайн с 1-based `index`, сортировка по `answeredAt` → `requestedAt` → `seq` → стороне.
- `reviewFrameState(timeline, count)` — read-only кадр после `count` ходов: `filledYou/filledOpp`, `piecesYou/piecesOpp` (`pieceFromMove` сопоставляет `dots` с отсортированными `cells`), `usedForYou/usedForOpp`, `lastRequestToYou/lastRequestToOpp`, `requester` (кто делает следующий запрос).
- `reviewCanContinue(timeline, count, rows)` — `false` для пустого таймлайна, закрытых 5 линий у любой стороны и хода с `result.sealsExit`.
- `truncateRecord(record, count)` — оставляет первые `count` ходов, пересчитывает `checksum`/`digest`; результат проходит `verify()` и готов к `appendMove()` (ветка «продолжить с этого хода»).
