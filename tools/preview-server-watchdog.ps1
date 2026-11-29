# Local preview only. The Multiplayer Server the Creator Hub starts (headless.exe)
# sometimes never joins the scene's room: the terminal then does nothing. This
# watches it and, if it has not joined in time, replaces it with the same server
# started here, retrying until one joins. Follows Play / stop; close the window to end it.
$WaitSec = 15
$ourLog = "$env:TEMP\dcl-preview-server.log"
$ours = $null; $owner = 0; $since = Get-Date; $said = ''

function Say($text) { if ($script:said -ne $text) { $script:said = $text; Write-Host "$(Get-Date -Format HH:mm:ss) $text" } }
function Stop-Ours { if ($script:ours -and -not $script:ours.HasExited) { $script:ours.Kill(); $script:ours.WaitForExit(3000) | Out-Null }; $script:ours = $null }
# Joined = the process holds the room's media connection: a UDP socket besides its
# first one. (Its log can't tell: the lines are buffered and show up late.)
function Test-Joined($id) { @(Get-NetUDPEndpoint -OwningProcess $id -ErrorAction SilentlyContinue).Count -ge 2 }
Say 'watching for a preview'
while ($true) {
  Start-Sleep -Seconds 1
  $listen = Get-NetTCPConnection -State Listen -LocalPort 8000 -ErrorAction SilentlyContinue | Select-Object -First 1
  $now = 0; if ($listen) { $now = $listen.OwningProcess }
  if ($now -ne $owner) {
    Stop-Ours
    $owner = $now; $since = Get-Date
    # A server older than this preview is left over from the last one: two would fight over the room.
    $start = (Get-Process -Id $owner -ErrorAction SilentlyContinue).StartTime
    if ($owner -and $start) { Get-Process headless -ErrorAction SilentlyContinue | Where-Object { $_.StartTime -lt $start } | Stop-Process -Force -Confirm:$false }
  }
  if ($owner -eq 0) { Say 'no preview running'; continue }

  $ourId = 0; if ($ours -and -not $ours.HasExited) { $ourId = $ours.Id }
  $others = @(Get-Process headless -ErrorAction SilentlyContinue | Where-Object { $_.Id -ne $ourId })
  if ($ourId) { $joined = Test-Joined $ourId } else { $joined = $others.Count -gt 0 -and (Test-Joined $others[0].Id) }
  if ($joined) { $since = Get-Date; Say 'server joined: ready to play'; continue }
  if (((Get-Date) - $since).TotalSeconds -lt $WaitSec) { Say 'server starting...'; continue }

  Say 'server did not join: starting another'
  Stop-Ours
  $others | ForEach-Object { Stop-Process -Id $_.Id -Force -Confirm:$false -ErrorAction SilentlyContinue }
  $exe = Get-ChildItem "$env:LOCALAPPDATA\npm-cache\_npx\*\node_modules\@dcl-regenesislabs\bevy-headless-server-win32-x64\bin\headless.exe" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $exe) { Say 'headless.exe not found'; $since = Get-Date; continue }
  $ours = Start-Process $exe.FullName -ArgumentList '--realm http://localhost:8000 --server-mode --location 0,0 --preview' -WorkingDirectory $exe.DirectoryName -WindowStyle Hidden -PassThru -RedirectStandardOutput $ourLog -RedirectStandardError "$ourLog.err"
  $since = Get-Date
}
