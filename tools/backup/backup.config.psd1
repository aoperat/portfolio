@{
  # 포트폴리오 방문 통계와 방문자 활동 기록 매일 백업 설정. tools\backup\backup.ps1 이 실행될 때마다 이 파일을 읽는다.
  # 값을 고치고 저장하면 다음 실행부터 적용된다 (예약 작업을 다시 등록할 필요 없음).
  # 경로는 작은따옴표 안에 그대로 쓴다. 역슬래시를 두 번 쓰지 않는다.

  # 백업 파일을 만드는 곳 (이 PC). backup.log 도 여기에 쌓인다.
  # 일부러 저장소 폴더(C:\WorkSpaces\portfolio) 밖에 둔다. 사이트 이미지는 저장소 폴더를 통째로 담기 때문에,
  # 안에 두면 방문자 기록과 로그인 정보가 든 파일이 사이트와 함께 공개될 수 있다.
  BackupDir = 'C:\WorkSpaces\portfolio-backup'

  # 사본을 두는 곳 (외장 디스크). 디스크가 꽂혀 있지 않으면 건너뛰고 기록만 남긴다(실패로 치지 않음).
  # 사본을 만들지 않으려면 '' 로 둔다.
  CopyDir = 'F:\01_server-backup\portfolio-stats'

  # 보관 일수. 이보다 오래된 백업은 BackupDir 와 CopyDir 양쪽에서 지운다.
  KeepDays = 7

  # 아래는 보통 바꿀 일이 없다.
  Volume = 'portfolio_stats-data'            # 통계 데이터가 든 Docker 볼륨
  TrackVolume = 'portfolio_track-data'       # 방문자 활동 기록이 든 Docker 볼륨. '' 로 두면 이 백업은 건너뛴다
  HelperImage = 'portfolio-stats-backup:local' # sqlite3 명령이 든 보조 이미지 (tools\backup\Dockerfile)
}
