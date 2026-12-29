-- 0011: college and graduation year become optional on the early-access form, so learners outside college can join.
-- Safe on a live database and with the previous API version. Run it before deploying the API that allows blanks.
alter table public.early_access_signups alter column college drop not null;
alter table public.early_access_signups alter column grad_year drop not null;
