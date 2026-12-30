-- For the SQL Editor of Supabase, once, after the website is online: reminders on the laptop and
-- in browsers. The website is only called when a reminder is due. The phone app doesn't need this.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Every minute
select cron.schedule('sleeves-reminders', '* * * * *', $$
  select net.http_post(url := 'https://sleeves-notes.vercel.app/api/remind', timeout_milliseconds := 20000)
  where exists (select 1 from public.reminder where due <= now())
$$);

-- Every night: versions of notes older than 30 days, and the job's own log
select cron.schedule('sleeves-cleanup', '17 20 * * *', $$
  select net.http_post(url := 'https://sleeves-notes.vercel.app/api/remind', timeout_milliseconds := 20000);
  delete from cron.job_run_details where end_time < now() - interval '3 days';
$$);
