-- OPTIONAL MANUAL ACTIVATION. Do not execute automatically or on production before approval.
-- Keep the existing schedule, Vault credentials, HTTP timeout and cron job ID.
-- Only bypass the HTTP call when none of the three claims (including overdue
-- staff-message reminders) could find work. A new job waits at most for the next
-- existing cron tick. cron.job_run_details remains enabled and unchanged.
begin;
do $guard$
declare
  job_id bigint;
  original text;
  prefix constant text := $prefix$select case when
    exists(select 1 from sg10_private.push_jobs j where j.due_at<=now() and j.attempts<8)
    or exists(select 1 from sg10_private.native_push_jobs j where j.due_at<=now() and j.attempts<8)
    or exists(select 1 from sg10_private.staff_message_push j where j.due_at<=now() and j.attempts<8)
    or exists(select 1 from public.sg10_staff_messages m
      where m.read_at is null and m.alerted_at is null and m.reply_to is null
        and m.created_at<now()-interval '10 minutes')
  then (
/* sg10_idle_guard_original_start */
$prefix$;
  suffix constant text := $suffix$
/* sg10_idle_guard_original_end */
  ) else null::bigint end;$suffix$;
begin
  select jobid, command into strict job_id, original
    from cron.job where jobname='sg10-push-delivery' and active and schedule='20 seconds';
  if position('/* sg10_idle_guard_original_start */' in original)>0 then return; end if;
  -- Fail closed if the job is no longer the expected single HTTP SELECT.
  original:=regexp_replace(original,'[;[:space:]]+$','','g');
  if original !~* '^[[:space:]]*select[[:space:]]+net[.]http_post[[:space:]]*[(]'
     or original !~ '[)]$' or position(';' in original)>0
     or position('sg10-push' in original)=0 then
    raise exception 'Unexpected push cron command: inspect privately before adapting';
  end if;
  perform cron.alter_job(job_id, command:=prefix||original||suffix);
end;
$guard$;
commit;
