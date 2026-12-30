-- OPTIONAL MANUAL ROLLBACK of optimizar_push_cron.sql.
-- Restores only the pre-existing command; no schedule, job ID, data or grants change.
begin;
do $guard$
declare
  job_id bigint;
  guarded text;
  original text;
  start_marker constant text := '/* sg10_idle_guard_original_start */';
  end_marker constant text := '/* sg10_idle_guard_original_end */';
  start_at integer;
  end_at integer;
begin
  select jobid, command into strict job_id, guarded from cron.job where jobname='sg10-push-delivery';
  start_at:=position(start_marker in guarded);
  end_at:=position(end_marker in guarded);
  if start_at=0 and end_at=0 then return; end if;
  if start_at=0 or end_at<=start_at+length(start_marker) then
    raise exception 'Unexpected push guard: inspect privately before rollback';
  end if;
  original:=trim(substr(guarded,start_at+length(start_marker),end_at-start_at-length(start_marker)));
  if original !~* '^[[:space:]]*select[[:space:]]+net[.]http_post[[:space:]]*[(]'
     or original !~ '[)][[:space:]]*$' or position(';' in original)>0 then
    raise exception 'Unexpected original command: inspect privately before rollback';
  end if;
  perform cron.alter_job(job_id, command:=original);
end;
$guard$;
commit;
