-- 업무 기록 무결성 제약 (Prisma 스키마로 표현할 수 없는 CHECK 제약)
-- 1) 실행 중 타이머는 본인 user_id 로만 표시되고 종료 시각이 없어야 한다.
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_running_check"
  CHECK ("running_user_id" IS NULL OR ("running_user_id" = "user_id" AND "ended_at" IS NULL));
-- 2) 종료되지 않은 기록은 반드시 실행 중 타이머여야 한다.
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_open_is_running_check"
  CHECK ("ended_at" IS NOT NULL OR "running_user_id" IS NOT NULL);
-- 3) 시간 순서와 경과 시간 일관성
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_time_order_check"
  CHECK ("ended_at" IS NULL OR "ended_at" >= "started_at");
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_duration_check"
  CHECK (("ended_at" IS NULL AND "duration_sec" IS NULL) OR ("ended_at" IS NOT NULL AND "duration_sec" >= 0));
-- 4) 한 기록은 24시간을 넘을 수 없다.
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_max_duration_check"
  CHECK ("duration_sec" IS NULL OR "duration_sec" <= 86400);
-- 5) 보고서 버전은 1 이상
ALTER TABLE "daily_report_versions" ADD CONSTRAINT "daily_report_versions_version_check" CHECK ("version" >= 1);
ALTER TABLE "weekly_report_versions" ADD CONSTRAINT "weekly_report_versions_version_check" CHECK ("version" >= 1);
