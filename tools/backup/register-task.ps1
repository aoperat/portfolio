# 예약 작업 portfolio-stats-backup 을 등록(또는 다시 등록)한다. 매일 04:30 에 backup.ps1 을 돌린다.
#   pwsh -NoProfile -File C:\WorkSpaces\portfolio\tools\backup\register-task.ps1
# 아기집(agizip-db-backup, 04:00)과 같은 구성: conhost.exe --headless 로 감싸 창이 뜨지 않고, 작업은 숨김(Hidden).
# PC 가 꺼져 있어 시간을 놓치면 켜진 뒤에 돌린다(StartWhenAvailable).
param(
  [string]$ScriptPath = (Join-Path $PSScriptRoot "backup.ps1"),
  [string]$TaskName = "portfolio-stats-backup",
  [string]$At = "04:30"
)
$ErrorActionPreference = "Stop"
$pwsh = (Get-Command pwsh).Source
$action = New-ScheduledTaskAction -Execute "$env:WINDIR\System32\conhost.exe" `
  -Argument "--headless `"$pwsh`" -NoProfile -ExecutionPolicy Bypass -File `"$ScriptPath`"" `
  -WorkingDirectory (Split-Path $ScriptPath)
$trigger = New-ScheduledTaskTrigger -Daily -At $At
$settings = New-ScheduledTaskSettingsSet -Hidden -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings `
  -Description "포트폴리오 방문 통계(GoatCounter) 매일 백업. 기록: C:\WorkSpaces\portfolio-backup\backup.log" -Force | Out-Null
Get-ScheduledTask -TaskName $TaskName | Format-List TaskName, State
