# 백업 파일이 정말 복원되는지 시험한다. 운영 중인 통계(컨테이너 portfolio-stats, 볼륨 portfolio_stats-data)는 건드리지 않는다.
#   pwsh -NoProfile -File C:\WorkSpaces\portfolio\tools\backup\restore-test.ps1            (가장 최근 백업)
#   pwsh -NoProfile -File C:\WorkSpaces\portfolio\tools\backup\restore-test.ps1 -File <백업 파일>
# 하는 일: 임시 볼륨에 백업을 넣고 → 같은 버전의 GoatCounter 를 임시로 띄워 → 응답하는지, 집계된 방문 수가 백업과 같은지 본다.
# 끝나면 임시 컨테이너와 임시 볼륨을 지운다. 진짜 복원 방법은 DOCKER.md 의 "통계 백업" 참고.
param(
  [string]$File,
  [string]$ConfigPath = (Join-Path $PSScriptRoot "backup.config.psd1"),
  [string]$StatsImage = "arp242/goatcounter:2.7.0"
)
$ErrorActionPreference = "Stop"
$cfg = Import-PowerShellDataFile $ConfigPath
$Image = [string]$cfg.HelperImage
if (-not $File) {
  $File = (Get-ChildItem $cfg.BackupDir -File -Filter "stats-*.sqlite3" | Sort-Object Name | Select-Object -Last 1).FullName
  if (-not $File) { throw "백업 파일이 없다: $($cfg.BackupDir)" }
}
$File = (Resolve-Path $File).Path
$vol = "portfolio-stats-restore-test"
$name = "portfolio-stats-restore-test"
function Invoke-Docker { $out = docker @args 2>&1; if ($LASTEXITCODE -ne 0) { throw "docker $($args[0]) 실패: $out" }; $out }
try {
  docker rm -f $name 2>&1 | Out-Null
  docker volume rm $vol 2>&1 | Out-Null
  Invoke-Docker volume create $vol | Out-Null
  # 백업 파일을 임시 볼륨에 넣는다 (주인을 GoatCounter 사용자 1000 으로).
  Invoke-Docker run --rm --network none -v "${vol}:/data" -v "$(Split-Path $File):/in:ro" $Image sh -c "cp '/in/$(Split-Path $File -Leaf)' /data/db.sqlite3 && chown -R 1000:1000 /data" | Out-Null
  $expected = [int]("$(Invoke-Docker run --rm --network none -v "${vol}:/data" $Image sqlite3 /data/db.sqlite3 'select coalesce(sum(total),0) from hit_counts')".Trim())
  # 포트를 밖으로 열지 않고 임시로 띄운다.
  Invoke-Docker run -d --name $name -v "${vol}:/home/goatcounter/goatcounter-data" $StatsImage | Out-Null
  $ok = $false
  foreach ($i in 1..30) {
    Start-Sleep -Seconds 1
    docker exec $name wget -q -O /dev/null http://127.0.0.1:8080/status 2>&1 | Out-Null
    if ($LASTEXITCODE -eq 0) { $ok = $true; break }
  }
  if (-not $ok) { throw "복원한 데이터로 GoatCounter 가 뜨지 않았다: $(docker logs --tail 20 $name 2>&1)" }
  docker stop $name 2>&1 | Out-Null
  $after = [int]("$(Invoke-Docker run --rm --network none -v "${vol}:/data" $Image sqlite3 /data/db.sqlite3 'pragma integrity_check; select coalesce(sum(total),0) from hit_counts' | Select-Object -Last 1)".Trim())
  $users = "$(Invoke-Docker run --rm --network none -v "${vol}:/data" $Image sqlite3 /data/db.sqlite3 'select count(*) from users')".Trim()
  if ($after -ne $expected) { throw "집계된 방문 수가 다르다 (백업 $expected, 띄운 뒤 $after)" }
  "OK 복원 시험 통과: $File"
  "   GoatCounter 가 이 백업으로 정상 응답함, 집계된 방문 $expected 건, 계정 $users 개"
} finally {
  docker rm -f $name 2>&1 | Out-Null
  docker volume rm $vol 2>&1 | Out-Null
}
