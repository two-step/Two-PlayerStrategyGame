# PuzzleStow · расширенные возможности matchlog (#44)

| Параметр | Значение |
|---|---|
| Статус | Реализовано в TS и Python, 2026-12-04 |
| Общая фикстура | `tests/fixtures/matchlog/extended.json` |
| Тесты | `tests/unit/matchlog.extended.test.ts`, `packages/matchlog-py/tests/test_extended.py` |

Все функции детерминированы и работают с каноническим `MatchRecord` v1. TS и Python дают одинаковые хэши, метрики и результаты операций.

## 1. Redaction

`redact(record, options)` собирает публикуемую запись:

| Опция | По умолчанию | Действие |
|---|---|---|
| `dropOpponent` | `true` | убрать ходы `side: opponent` и открыть `scope: self` с `scopeFilter: {side: "self"}` и `source` на полную запись |
| `anonymize` | `true` | заменить `id` на детерминистический UUID v4, выведенный из `digest` записи |
| `updatedAt` | исходное значение | фиксированная метка для воспроизводимых тестов |

Исходная запись не меняется; результат проходит `verify(..., { sourceRecord: original })`. Вход должен быть `scope: full`.

```ts
const published = redact(full, { dropOpponent: true, anonymize: true })
```

```python
published = redact(full, drop_opponent=True, anonymize=True)
```

## 2. Share-коды и ссылки

| Функция | Формат | Сжатие |
|---|---|---|
| `shareCode` / `share_code` | `psm1.<base64url(PS-CJ JSON)>` | нет |
| `shareLink` / `share_link` | `psg1.<base64url(gzip(PS-CJ JSON))>` | gzip, `mtime=0` |

`parseShareCode` / `parse_share_code` и `parseShareLink` / `parse_share_link` разбирают код и сразу вызывают строгую проверку записи. Разбор `psg1.` в TypeScript асинхронный (`CompressionStream`), в Python синхронный.

Код/ссылка — не подпись: они переносят уже проверенную запись. Подлинность по-прежнему подтверждают `checksum`, `digest` и `(пользовательский) ключ/источник`.

## 3. Метрики

`metrics(record)` возвращает:

- `moves`, `bySide.self`, `bySide.opponent`;
- `totalResponseMs`, `avgResponseMs` (целочисленное деление с округлением вниз), `maxResponseMs`;
- `fairPlayEvents`, `totalNewDead`, `maxOverhangPermille`, `sealedExitMoves`;
- `usedFigures` (отсортированный список) и `digest` записи.

Метрики вычисляются из уже проверенной записи; они не заменяют реплей.

## 4. Diff и merge

`diff(left, right)` сравнивает `checksum` и возвращает `addedSeq`, `removedSeq`, `changedSeq`. `changedSeq` сравнивает каноническое представление хода, а не ссылку на объект.

`merge(left, right, options)` объединяет ходы двух полных записей по `seq`:

- одинаковый `seq` с идентичным ходом — берётся один раз;
- конфликт — `strategy: "error"` (по умолчанию), `"left"` или `"right"`;
- результат получает `updatedAt` из опции (в тестах фиксируется) и пересчитанные `checksum`/`digest`.

Обе записи должны быть `scope: full`. После merge рекомендуется `verify()` — он поймает нарушение правил в объединённой истории.

## 5. CLI (Python)

```bash
puzzlestow-matchlog redact docs/matchlog/examples/full.json
puzzlestow-matchlog share docs/matchlog/examples/full.json
puzzlestow-matchlog share --gzip docs/matchlog/examples/full.json
puzzlestow-matchlog metrics docs/matchlog/examples/full.json
puzzlestow-matchlog merge docs/matchlog/examples/full.json docs/matchlog/examples/full.json
puzzlestow-matchlog diff docs/matchlog/examples/full.json docs/matchlog/examples/self.json
```

## 6. Проверка

```bash
npm test -- --run tests/unit/matchlog.extended.test.ts
PYTHONPATH=packages/matchlog-py python -m unittest discover -s packages/matchlog-py/tests -v
```

Эталонные значения: redaction id/checksum/digest, `shareCode`, хэш канонического JSON после gzip-round-trip, метрики, diff и merge-хэши хранятся в `tests/fixtures/matchlog/extended.json`.
