# 포트폴리오 방문 통계(GoatCounter)와 방문자 활동 기록(track) 매일 백업. 둘 다 SQLite 파일 하나씩이다. 예약 작업 portfolio-stats-backup 이 매일 04:30 에 실행한다.
#   pwsh -NoProfile -File C:\WorkSpaces\portfolio\tools\backup\backup.ps1
# 설정(백업 폴더, 사본 폴더, 보관 일수)은 옆의 backup.config.psd1 한 곳에서 바꾼다.
#
# 방식: sqlite3 의 ".backup" 명령. 통계 서버를 멈추지 않고, 쓰는 도중이어도 깨지지 않은 한 벌을 떠 준다.
#   - 돌아가는 중에 db.sqlite3 파일만 복사하면 아직 본 파일에 합쳐지지 않은 기록(-wal 파일)이 빠지거나 깨질 수 있다.
#   - GoatCounter 의 내보내기(export)는 방문 기록만 나오고 계정·설정이 빠져서 그대로 복원할 수 없다.
#   - 멈추고 복사하면 안전하지만 그 사이 방문이 집계되지 않는다.
# GoatCounter 이미지에는 sqlite3 명령이 없어서, 같은 볼륨을 잠깐 붙인 보조 컨테이너에서 뜬다.
# 방문자 활동 기록도 같은 방식으로 뜬다. 한쪽이 실패해도 다른 쪽은 뜬다.
# 결과는 <BackupDir>\backup.log 에 OK / FAIL 한 줄씩 남는다. 실패하면 종료 코드 1 (작업 스케줄러 "마지막 실행 결과"에도 보인다).
param(
  [string]$ConfigPath = (Join-Path $PSScriptRoot "backup.config.psd1")
)
$ErrorActionPreference = "Stop"
$log = "C:\WorkSpaces\portfolio-backup\backup.log"
$helper = "portfolio-stats-backup-run"   # 보조 컨테이너 이름. 이 스크립트만 만들고 지운다.
function Write-Log($m) {
  New-Item -ItemType Directory -Force (Split-Path $log) | Out-Null
  $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $m"
  Add-Content -Path $log -Value $line -Encoding utf8
  Write-Host $line
}
# 보관 기간이 지난 백업만 지운다. 이 스크립트가 만든 이름(stats-YYYYMMDD-HHMM.sqlite3, track-…)만 대상.
function Remove-OldBackups($dir, $prefix, $keepDays) {
  $old = @(Get-ChildItem $dir -File -Filter "$prefix-*.sqlite3" |
    Where-Object { $_.Name -match "^$prefix-\d{8}-\d{4}\.sqlite3$" -and $_.LastWriteTime -lt (Get-Date).AddDays(-$keepDays) })
  $old | Remove-Item -Force
  $old.Count
}
# 볼륨 하나의 SQLite 파일을 한 벌 떠서 $BackupDir\<prefix>-날짜-시간.sqlite3 로 꺼낸다. 만든 파일 경로를 돌려준다.
#   $db       볼륨 안의 파일 이름
#   $countSql 로그에 적을 건수를 세는 SQL,  $countLabel 그 건수의 이름
function Backup-Database($prefix, $volume, $db, $countSql, $countLabel) {
  $file = Join-Path $BackupDir "$prefix-$stamp.sqlite3"
  # 볼륨이 없으면 docker run 이 빈 볼륨을 새로 만들어 버리므로 먼저 확인한다.
  docker volume inspect $volume 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "볼륨이 없다: $volume (Docker 가 꺼져 있을 수도 있다)" }
  # 보조 컨테이너 안에서 한 벌을 뜨고 검사한 뒤 꺼낸다. 원래 서버와 같은 사용자(1000)로 돌려 파일 주인이 바뀌지 않게 한다.
  docker rm -f $helper 2>&1 | Out-Null
  try {
    $sh = "set -e; sqlite3 /data/$db `".timeout 30000`" `".backup /tmp/backup.sqlite3`"; " +
          'test "$(sqlite3 /tmp/backup.sqlite3 "pragma integrity_check")" = ok; ' +
          "sqlite3 /tmp/backup.sqlite3 `"$countSql`""
    $out = docker run --name $helper --user 1000:1000 --network none -v "${volume}:/data" $Image sh -c $sh 2>&1
    if ($LASTEXITCODE -ne 0) { throw "sqlite3 백업 또는 검사 실패 (exit $LASTEXITCODE): $out" }
    $count = [int]("$out".Trim())
    $out = docker cp "${helper}:/tmp/backup.sqlite3" $file 2>&1
    if ($LASTEXITCODE -ne 0) { throw "docker cp 실패: $out" }
  } finally {
    docker rm -f $helper 2>&1 | Out-Null
  }
  $size = (Get-Item $file).Length
  if ($size -lt 1) { throw "백업 파일이 비어 있다: $file" }
  $removed = Remove-OldBackups $BackupDir $prefix $KeepDays
  Write-Log "OK $file ($size bytes, $countLabel $count 건, 오래된 백업 ${removed}개 삭제)"
  $file
}

try {
  $cfg = Import-PowerShellDataFile $ConfigPath
  $BackupDir = [string]$cfg.BackupDir
  $CopyDir = [string]$cfg.CopyDir
  $KeepDays = [int]$cfg.KeepDays
  $Volume = [string]$cfg.Volume
  $TrackVolume = [string]$cfg.TrackVolume
  $Image = [string]$cfg.HelperImage
  if (-not $BackupDir) { throw "설정에 BackupDir 가 없다 ($ConfigPath)" }
  if ($KeepDays -lt 1) { throw "KeepDays 는 1 이상이어야 한다 ($ConfigPath)" }
  if (-not $Volume -or -not $Image) { throw "설정에 Volume 또는 HelperImage 가 없다 ($ConfigPath)" }
  $log = Join-Path $BackupDir "backup.log"
  New-Item -ItemType Directory -Force $BackupDir | Out-Null
  $stamp = Get-Date -Format 'yyyyMMdd-HHmm'
  docker image inspect $Image 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) {
    $out = docker build -q -t $Image $PSScriptRoot 2>&1
    if ($LASTEXITCODE -ne 0) { throw "보조 이미지 만들기 실패: $out" }
  }
} catch {
  Write-Log "FAIL $($_.Exception.Message)"
  exit 1
}

# 뜰 것 목록. 하나가 실패해도 나머지는 뜬다.
$targets = @(
  @{ Prefix = 'stats'; Volume = $Volume; Db = 'db.sqlite3'; Sql = 'select coalesce(sum(total),0) from hit_counts'; Label = '집계된 방문' }
)
if ($TrackVolume) {
  $targets += @{ Prefix = 'track'; Volume = $TrackVolume; Db = 'track.sqlite3'; Sql = 'select count(*) from visits'; Label = '방문 기록' }
}
$failed = $false
$files = @()
foreach ($t in $targets) {
  try {
    $files += @{ Prefix = $t.Prefix; File = (Backup-Database $t.Prefix $t.Volume $t.Db $t.Sql $t.Label) }
  } catch {
    Write-Log "FAIL $($t.Prefix): $($_.Exception.Message)"
    $failed = $true
  }
}

# 사본 (외장 디스크). 디스크가 없으면 건너뛴다. 여기서 실패해도 위에서 만든 백업은 그대로 남는다.
if ($CopyDir -and $files.Count) {
  $root = [System.IO.Path]::GetPathRoot($CopyDir)
  if (-not $root -or -not (Test-Path $root)) {
    Write-Log "SKIP 사본: $root 디스크가 없어 건너뜀 ($CopyDir)"
  } else {
    foreach ($f in $files) {
      try {
        New-Item -ItemType Directory -Force $CopyDir | Out-Null
        $copy = Join-Path $CopyDir (Split-Path $f.File -Leaf)
        Copy-Item $f.File $copy -Force
        if ((Get-FileHash $copy).Hash -ne (Get-FileHash $f.File).Hash) { throw "사본이 원본과 다르다: $copy" }
        $removed = Remove-OldBackups $CopyDir $f.Prefix $KeepDays
        Write-Log "OK 사본 $copy (오래된 사본 ${removed}개 삭제)"
      } catch {
        Write-Log "FAIL 사본 ($CopyDir): $($_.Exception.Message)"
        $failed = $true
      }
    }
  }
}
if ($failed) { exit 1 }
