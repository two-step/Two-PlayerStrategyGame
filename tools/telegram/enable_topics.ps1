# PuzzleStow — включить темы в личке @puzzlestow_bot (Bot API 9.4 / 10.5)
# Что делает: setMySettings(has_topics_enabled=true, allows_users_to_create_topics=false,
#             has_topic_sidebar=true) и проверяет результат через getMe.
# Темы конкретному пользователю бот создаёт сам при первом /start (см. bot/topics.ts).
#
# 1) Токен читается из BOT_TOKEN; если в окружении нет — из .env.local в корне репо. Не коммитить.
# 2) Запуск:  pwsh -File tools/telegram/enable_topics.ps1
# 3) Проверка: getItem.has_topics_enabled = true, в личке бота виден сайдбар тем.

$ErrorActionPreference = 'Stop'
$token = $env:BOT_TOKEN
if (-not $token) {
  $envPath = Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) '.env.local'
  if (Test-Path -LiteralPath $envPath) {
    foreach ($line in Get-Content -LiteralPath $envPath) {
      if ($line -match '^\s*BOT_TOKEN\s*=\s*(.*?)\s*$') {
        $token = $Matches[1].Trim().Trim('"').Trim("'")
        break
      }
    }
  }
}
if (-not $token) { Write-Error 'Set BOT_TOKEN in .env.local or process environment' }

$base = "https://api.telegram.org/bot$token"
$r = Invoke-RestMethod -Method Post -Uri "$base/setMySettings" -Body @{
  has_topics_enabled = 'true'
  allows_users_to_create_topics = 'false'
  has_topic_sidebar = 'true'
} -ContentType 'application/x-www-form-urlencoded; charset=utf-8'
if (-not $r.ok) { Write-Error "setMySettings -> $($r | ConvertTo-Json -Compress)" }
Write-Host 'OK  setMySettings'

$me = Invoke-RestMethod -Method Get -Uri "$base/getMe"
if (-not $me.ok -or -not $me.result.has_topics_enabled) {
  Write-Error "Forum topic mode is still off: $($me | ConvertTo-Json -Compress)"
}
Write-Host ("OK  getMe: topics={0}, sidebar={1}" -f $me.result.has_topics_enabled, $me.result.has_topic_sidebar)
