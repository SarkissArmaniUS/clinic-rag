-- Schedule a daily refresh of demo slots (requires the pg_cron extension).
-- Run once in the Supabase SQL Editor. The schedule is in UTC (03:00 UTC daily).
create extension if not exists pg_cron;

select cron.schedule('refresh-demo-slots', '0 3 * * *', $$select seed_demo_slots();$$);

-- To remove the job:
-- select cron.unschedule('refresh-demo-slots');
