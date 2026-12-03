---
name: reference-tools-stack
description: "Where things live — stack, hosting, full path inventory, repos, MCP/Composio split and per-session availability, doc-reading quirks, fetch limitations, broken formatter"
metadata:
  node_type: memory
  type: reference
  originSessionId: 62bddeee-7f96-4ba5-8410-e00ca824af19
  modified: 2026-11-17T12:00:00.000Z
---

**Stack:** PuzzleStow site — React/TypeScript/Vite; Supabase (Auth + DB); Telegram bot (planned). PairSec — Next.js + MapLibre, Telegram-first orientation, MapLibre for maps.

**Hosting:** puzzlestow.com (live), pair-sec.com (live; HTTP 403 = active), domain.by shared hosting (MySQL acceptable for `feed_events` only).

**Environments:** dev server `npm run dev` at **http://localhost:8443/** — Sergey also exposes it on the LAN at **http://192.168.100.171:8443/** (openable from other devices/browser; he starts it himself, so launch it in chat only if he hasn't). On the site the **'Test' button opens the working test implementation of the game** (`DevTestPage`). Production: https://puzzlestow.com. Figma version Sergey stopped at: https://slept-daisy-01090878.figma.site

**Paths (current, 2026-11-22):**

| What | Path |
|---|---|
| Site sources | `D:\4work\vc\PuzzleStow\Two-PlayerStrategyGame` |
| **Mobile app sources (own git)** | `D:\4work\vc\PuzzleStow\Mobile` — pnpm monorepo `packages/rules`, `packages/ui`, `apps/mobile`; GitHub `two-step/puzzlestow-mobile` |
| Documents, memory, specs | `D:\4work\puzzlestow\artifacts` |
| **Memory (md, for agents)** | repo `docs/memory/` (index `MEMORY.md`); copies at `D:\4work\puzzlestow\artifacts\Memory` |
| **Current handoff** | repo `docs/PUZZLESTOW_STATE.md` — one file, **no date in the name**; the date sits in its header. Older dated files (`…2026-11-17.md`) are history only |
| **Telegram bot** | code in repo `bot/` (`npm run bot`); profile script `tools/telegram/set_bot_profile.ps1`; concept/review docs in `artifacts` + `D:\4work\puzzlestow\telegram` |
| **Mobile design — FINAL export** | `D:\4work\puzzlestow\mobile` + `mobile/Claude_Design_pack/` |
| «Лодары» universe | `D:\4work\puzzlestow\Universe` |
| YouTube strategy | `D:\4work\puzzlestow\YouTube` |
| Comics | `D:\4work\puzzlestow\КОМИКСЫ` |
| **PairSec — separate product** | `D:\4work\PairSec` (one level ABOVE puzzlestow; has its own `TO_DO.docx` and specs) |
| OSM/map work folder | `D:\4work\puzzlestow\PairSec` — workspace for preparing wide map usage in PairSec |

**Repo:** private GitHub `two-step/Two-PlayerStrategyGame`, branch `main` — `https://github.com/two-step/Two-PlayerStrategyGame`. It was **inaccessible via web_fetch or GitHub MCP in past sessions**; git and the sources are local — prefer that.

**Design tools:** **Figma is no longer the main channel for edits** (decision 2026-10-09) — it stays only for surfaces that don't exist yet: mobile screens, Vote page, Leagues/Tournaments. Figma Make free-tier credits are exhausted; Lovable for prototyping; **Claude Design** produced the mobile design pack (`mobile/Claude_Design_pack/`) and `PuzzleStow_PrintPlay_Kit.pdf`.

**MCP (2026-11-20, see `reference-mcp-deepai.md`):** the project-root `.mcp.json` was **deleted** — the desktop never read it. MCP now works in DeepAI Code via `<PI_CODING_AGENT_DIR>\mcp.json`: **supabase** (OAuth, project ref `ioogpxkyckukduzzvjot`), **composio** (aggregator, GitHub under `two-step`), **context7** (key). The old decision 2026-10-09 stands: Supabase — direct MCP (schema, migrations, RLS), everything else — through Composio. Supabase migrations are callable from chat via `apply_migration`; manual SQL Editor is no longer required.

**CORRECTION (verified on disk 2026-10-26): `.env.local` DOES exist** in `D:\4work\vc\PuzzleStow\Two-PlayerStrategyGame`, containing `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. It is gitignored (`.gitignore` line `.env*`), and `.env.example` documents both keys with «Copy to .env.local (gitignored) and fill in real values». `src/lib/supabaseClient.ts` reads them via `import.meta.env` and `console.error`s if missing. **So the handoff's §10 answer «таких переменных нет, связь через MCP server» is wrong** — the running app talks to Supabase through these env vars; the MCP server is a separate, additional channel for schema work. Do not "fix" a missing-env problem that doesn't exist, and never print these values.

**`.mcp.json` (obsolete):** the file existed in the project root (gitignored) with the context7 server and a plaintext `CONTEXT7_API_KEY` — contrary to the TO_DO 46 principle «все строки – в переменных окружения». **Removed by Sergey on 2026-11-20** after MCP moved to `<PI_CODING_AGENT_DIR>\mcp.json` (see `reference-mcp-deepai.md`); the context7 key lives there now, outside any repo.

**Actual stack (read from `package.json` / `vite.config.ts` / `tsconfig.json` / `.mise.toml`, updated 2026-11-22):** React 19 + ReactDOM 19, Vite 8, TypeScript 5.7 with **`strict: true`** and `noFallthroughCasesInSwitch`, Tailwind CSS v4 via `@tailwindcss/vite` (no tailwind.config / postcss config needed), `@supabase/supabase-js` ^2.116, **`jspdf` ^4.2 + `jspdf-autotable`** (Print&Play and game-report PDF export), **`pino`** (structured logs of the bot), alias `@` → `./src`. Node 22 pinned in `.mise.toml`; both `package-lock.json` and `pnpm-lock.yaml` are present (npm is what CI and the battery use; the lockfile must be regenerated across platforms — npm/cli#4828). Scripts: `dev` = `vite --host 0.0.0.0` (port `$PORT`, default **8443**, `strictPort: true`), `build`, `preview`, `lint`, `test`, `test:coverage:site`, `format` (broken), **`bot`** = `node --env-file-if-exists=.env.local --experimental-transform-types bot/bot.ts`. **Tests and lint exist since 2026-11-20:** vitest 5.1.1 + `@vitest/coverage-v8`, ESLint 10 (zero warnings); site coverage gate 80.7 % passed. `tsconfig.json` `include` = `["src", "bot", "tests", …]`.

**Running tests from the Claude desktop sandbox fails — expected:** `node_modules` was installed on Windows, so `npx vitest` looks for `node.exe` and the rolldown native binding for Linux is absent (`@rolldown/binding-wasm32-wasi`). `node --experimental-transform-types <script>` on plain `.ts`/`.mjs` files **does** work, as does `tsc --noEmit`. So: compile/lint-style checks and regression scripts can run here; the vitest battery runs on Sergey's machine.

**`oxfmt` (`npm run format`) is BROKEN — do not run (2026-11-17):** it eats `;` from type annotations and bloats TSX ~2.4×. A Claude Code session had to restore files from git and re-apply edits manually. Formatter fix is separate work; `tsc --noEmit` is the compile check in the meantime (clean as of 2026-11-17).

**Figma Make removed from the build (item 27, commit `4c5a971`, 2026-11-17):** `package.json` is now named `puzzlestow`; `vite.config.ts` carries only `react()` + `tailwindcss()`, the `@` alias and server/preview ports (8443, strictPort); `index.html` has real `lang`/`title`/`description` instead of `<!-- figma:* -->` slots; the `.figma/` directory is deleted from git and disk. No build-time Figma references remain in code (historical Figma-era documents in `src/imports/` are untouched archives).

**Codebase shape (2026-11-22):** `src/App.tsx` — all pages in one file (4679 lines; the `git diff` shows ~10 k changed lines only because of CRLF/LF churn, see the editing trap below), `src/engine/rules.ts`, `src/engine/opponentEngine.ts`, `bot/` (~1.1 k lines across `api/bot/handlers/game/parse/render/i18n/figures`), `src/lib/supabaseClient.ts`, `src/main.tsx`, `src/index.css`. Exactly **one `export default`** (`App`); **no classes and no enums** — TO_DO 46e is satisfied. 7+ SQL migrations in `supabase/migrations/` (music/news public read, `game.*` flags). Engine diagnostics: `tests/regressions/*.mjs` + `tests/unit/*.test.ts`.

**Editing trap — CRLF/LF churn (verified 2026-11-22):** the working tree holds some text files with CRLF (`src/App.tsx`, `src/engine/rules.ts`) and others with LF (`tests/fixtures/otgruzka_figures.json`), and `.gitattributes` declares **no `text`/`eol` rules** for them. Any editor that touches a file with the "other" ending rewrites the whole file and produces a fake ±9000-line diff; `git add` of such a file **changes nothing real but pollutes history**. Rules learned the hard way: (a) check `git diff -w --stat` first — if it is empty, the change is whitespace only and must not be committed; (b) stage individual, genuinely changed files, never `git add -A`; (c) `hash-object -w` + `git update-index --cacheinfo` stages only the real content; (d) **never run `hash-object -w` on an LFS-tracked working file** — it writes the raw file into `.git/lfs/objects` under its sha256 so the *next* `git add` commits the bytes instead of a pointer. Older LFS files (music, the mobile spec docx) are already byte-identical to the server object — leave them alone.

**Sandbox ↔ git hygiene (Claude desktop, 2026-11-23):** `git add` in this environment dies with `.git/index.lock: File exists` after the first operation, and the stale lock cannot be removed from the shell (EPERM). Practical order: `unlink .git/index.lock` (via Bash) → `git add <explicit paths>` → `git status --short` only while the lock is absent. Commits and pushes are done by Sergey or by the DeepAI session on his machine.

**Reading `.docx` reliably:** `unzip` the file and parse `word/document.xml` (node script; **python3 is not available in the DeepAI Code chat on this machine** — the extraction must run inside the project directory). Read `w:color` to detect the red DONE marker (`EE0000`), `w:numId`/`w:ilvl` to reconstruct true multi-level numbering (sub-lists render as 30a–g, 44a–h, 46a–f), and `word/comments.xml` for Word comments. `tools/Check-Todo.ps1` + `TO_DO_report.md` in artifacts are the scheduled checker (item 9); the script still mis-numbered a plain line break as item 11 once — verify numbers against the file.

**Document-reading limitations (2026-10-09):** `design_system_v1_2.pdf` **yields no extractable text** (images only) — tokens were recovered from the `.docx` version, which is enough; a separate `.md` rendering of DS v1.2 is **not needed**.

**Web fetch limitations:** puzzlestow.com and slept-daisy-01090878.figma.site **both block automated fetchers** — screenshots or pasted HTML are the reliable alternative.

**Model selector:** set **globally**, not per-project (Sergey's note, 2026-09).

**Installing skills:** the `npx skills` CLI (`vercel-labs/skills`, ecosystem at skills.sh) installs globally into coding-agent folders on disk (`~/.claude/skills`, `~/.codex/skills`, ~40 more) — those paths are read-only in this app and register nothing here. The app's own global-install path is saving the skill (`save_skill`), which makes it available across all projects. `find-skills` was installed this way (2026-10-02).

**Why:** half of the friction in past sessions came from assuming a connector or fetch would work. **How to apply:** probe connector availability at the start of a session; if a repo read is needed, ask for an upload rather than attempting web/GitHub fetch.
