# FTP-доступ к продакшн-серверу (выкладка билда)

**Настроено 2026-12-01.** Соединение предназначено для автоматизации выкладки нового билда
**в связке с релизом GitHub** по [`docs/RELEASE_AUTOMATION.md`](../RELEASE_AUTOMATION.md):
релизация даёт версию/тег/артефакт, FTP — доставку содержимого `dist/` на сервер.
Точечный справочник; состояние цикла релиза ведётся в `RELEASE_AUTOMATION.md`,
человеческая часть нотес — в [`docs/WHATS_NEW.md`](../WHATS_NEW.md).

## 1. Параметры соединения

| Параметр | Значение |
|---|---|
| Хост | `93.84.119.240` |
| Порт | `21` |
| Протокол | `ftp` (не FTPS, не SFTP) |
| Пользователь | `pairsecc_ftp0503` |
| Пароль | зашифрован (`enc:…`), хранится в конфигах MCP; открытым текстом в документах не пишется |
| Источник параметров | `D:\4work\vc\PuzzleStow\pairsecc_ftp0503.ftp_settings.xml` (FileZilla; `Logontype=2` — пароль запрашивается при входе, в XML его нет) |

## 2. MCP-коннектор `ftp-server`

- Пакет `mcp-server-ftp` **v1.4.1**, Tools: `list-directory`, `download-file`, `upload-file`,
  `edit-file`, `append-file`, `create-directory`, `delete-file`, `delete-directory`,
  `rename-file`, `upload-local-file`, `download-to-local`.
- Установлен в стабильный путь `C:/Users/two-s/.mcp-servers/mcp-server-ftp` (вместе с `keytar`).
  **Не переключать на `npx -y mcp-server-ftp`:** keytar — опциональная нативная зависимость,
  при установке через npx её сборка может не пройти, и расшифровка пароля упадёт.
- Одинаковый блок `ftp-server` прописан в трёх клиентах:
  `~/.workbuddy-ai/mcp.json` (поле `exposure: "deferred"`), `~/.claude.json` (глобальный
  `mcpServers`), `~/.cursor/mcp.json`. Бэкапы — `*.bak-ftp` рядом с каждым файлом.
- Инструменты потоковой передачи (`upload-local-file`, `download-to-local`) включены только
  при заданной `FTP_LOCAL_ROOTS` (на Windows пути через `;`). Сейчас переменная не выставлена;
  ставить осознанно, только если нужно заливать крупные файлы без проксирования через вызов.

## 3. Секреты

- Пароль в конфигах — значение вида `enc:<iv>:<tag>:<ciphertext>` (AES-256-GCM).
- Ключ (64 hex-символа) лежит в **Windows Credential Manager**: service `mcp-server-ftp`,
  account `FTP_ENCRYPTION_KEY`. В репозиторий и документы не пишется.
- Ключ читается любым процессом от имени пользователя `two-s`, поэтому один и тот же блок
  конфига работает во WorkBuddy, Claude Code и Cursor.
- **Подключение нового клиента:** скопировать блок `ftp-server` целиком из любого существующего
  конфига. Не генерировать новый ключ и не перешифровывать пароль — иначе старые конфиги
  перестанут расшифровываться.
- Проверка расшифровки (из каталога установки):
  `node --input-type=module -e "import('./build/keychain.js').then(async m=>{await m.loadEncryptionKey();const {decrypt}=await import('./build/crypto.js');console.log(decrypt('<enc:… из конфига>')?'OK':'FAIL')})"`

## 4. Состояние сервера и нюансы выкладки

Корень FTP на 2026-12-01: `server.js`, `package.json`, `index.html`, `assets/`,
`server.js.bak-20260813`.

**Наблюдения при первой реальной выкладке (2026-12-01, ProFTPD):**

- Протокол — ProFTPD (`SYST: UNIX Type: L8`). `FEAT` объявляет `REST STREAM`, но сервер
  отвечает `451 Append/Restart not permitted` на `APPE`, а `REST <offset>` + `STOR` рвёт
  data-сокет: **дозагрузку больших файлов сделать нельзя**, только полная передача.
- Длинные передачи по обычному FTP обрываются на 60–70 с; по FTPS (`curl -k --ssl-reqd`)
  большой mp3 один раз прошёл целиком, но повторы тоже рвутся. Надёжная схема — заливать
  в **временное имя** (`assets/_tmp_<name>`), сверять `SIZE` с локальным файлом и только
  потом `RNFR/RNTO` на рабочее имя; неудачные попытки не портят рабочие файлы.
- При большом числе подключений сервер временно закрывает даже TCP-сессию без баннера
  (`FIN` сразу после connect). Это временное ограничение, проходит после паузы.
- Старый `index.html` на сервере содержал `noindex, nofollow` и `og:title = Figma Make App`
  (хвост Figma Make). Локальный канонический билд этих строк не содержит; при выкладке
  `index.html` заменяется целиком. `server.js` раздаёт содержимое `INDEX_PATH` на любые
  запросы — статику (`assets/`) обслуживает fronting proxy, **`server.js` не трогать**.
- **Подтверждено эмпирически 2026-12-05:** статикой отдаётся **только `/assets/`**, и то не
  любой файл: `/assets/index-<hash>.js|css` приходят с корректным типом, а `/assets/*.html` —
  снова `index.html` (897 байт). Всё остальное (`/favicon.ico`, `/robots.txt`, `/tg-login.html`)
  тоже `index.html`. **Отдельные `.html`-страницы на этом хостинге разместить нельзя.**
  Следствие: новые публичные экраны делаются **маршрутами SPA** — путь отдаёт `index.html`,
  ветвление в `src/main.tsx` (`/tg-login`, `/tg-return` → `src/TelegramBridge.tsx`).
  Канонический хост — `www.puzzlestow.com` (apex отдаёт 301 на www).

- Это **не чистый статический хостинг**: в корне есть `server.js` и `package.json`, то есть
  на сервере запущен node-процесс. Точное назначение `server.js` не разбиралось — **не трогать
  без явной задачи**.
- Билд `vite build` — статические файлы. Выкладка = замена `index.html` и содержимого `assets/`.
- Перед заменой делать бэкап: на сервере уже есть прецедент `server.js.bak-20260813`.
- Имена ассетов хешируются (`assets/*-<hash>.js/css`): старые хешированные файлы можно убрать
  только после успешной проверки новой сборки, не до неё.
- `README.md` в корне репо нет — нюансы выкладки собраны здесь и в `RELEASE_AUTOMATION.md`.

## 5. Проверка соединения (выполнялось 2026-12-01, успешно)

1. `loadEncryptionKey()` → ключ из Credential Manager, длина 64.
2. `decrypt('enc:…')` → исходный пароль.
3. FTP-логин на `93.84.119.240:21` под `pairsecc_ftp0503` → успех.
4. MCP handshake + `tools/list` → 11 инструментов.
5. `tools/call list-directory` для `/` → 5 записей (см. §4).

## 6. Порядок выкладки вместе с релизом

1. Локально: регрессии, `tsc --noEmit`, `vite build`, lint — до релиза (см. `AGENTS.md`).
2. Релиз по `docs/RELEASE_AUTOMATION.md`: workflow_dispatch или пуш тега `v*`; получаем тег
   и `puzzlestow-vX.Y.Z-dist.zip`.
3. Обновить `docs/WHATS_NEW.md` — человеческая часть нотес (авто-нотесы дают только список
   коммитов), при необходимости залить в тело релиза через PATCH `/releases/{id}`.
4. Через `ftp-server`: `list-directory` → бэкап существующих `index.html`/`assets` → залить
   содержимое `dist/` → `list-directory` для контроля → проверить открытие сайта.
5. Зафиксировать результат датированной записью в `docs/memory/project-state.md`.

**Важно:** workflow `.github/workflows/release.yml` сам **не выкладывает на FTP** — он только
создаёт GitHub Release и zip. FTP-шаг сейчас выполняется агентом в сессии через MCP.
Автоматизация этого шага (secrets в GitHub Actions вместо локального keychain) — отдельная задача.

## 7. Если MCP-инструменты FTP не видны в сессии

Блок `ftp-server` может присутствовать в `~/.workbuddy-ai/mcp.json`, но его инструменты
не попадать в список доступных tools текущей сессии. Это **не** означает, что доступ lost:
локальный пакет и ключ в Credential Manager работают напрямую.

Проверенный обходной путь (2026-12-13, только чтение/сверка):

1. Прочитать `mcpServers["ftp-server"].env` из `~/.workbuddy-ai/mcp.json` — не печатать `FTP_PASSWORD`.
2. `await loadEncryptionKey()` из `C:/Users/two-s/.mcp-servers/mcp-server-ftp/build/keychain.js`,
   затем `decrypt(FTP_PASSWORD)` из `.../build/crypto.js`.
3. Подключиться через `basic-ftp` из `.../node_modules/basic-ftp/dist/index.js` с
   `host/port/user` из того же `env`, `protocol = ftp`.
4. `client.list('/')` и `client.list('/assets')` — сверка имён и `size` с локальным `dist/`.

Для самой выкладки соблюдать §4: заливать во временное имя, сверять `SIZE`, затем `RNFR/RNTO`;
`server.js` и `package.json` не трогать. При совпадении всех размеров выкладка уже выполнена —
повторно заливать не нужно.
