/* Email reminders now go out in the same hourly run as phone pushes, and both
   record what they sent here. channel says which one; each reminder is sent at
   most once per channel. reminder_dispatch_logs is no longer written. */
alter table public.reminders_sent
  add column if not exists channel text not null default 'push';

alter table public.reminders_sent drop constraint if exists reminders_sent_channel_check;
alter table public.reminders_sent
  add constraint reminders_sent_channel_check check (channel in ('push', 'email'));

alter table public.reminders_sent
  drop constraint if exists reminders_sent_subscription_id_kind_target_date_key;
alter table public.reminders_sent drop constraint if exists reminders_sent_once_per_channel;
alter table public.reminders_sent
  add constraint reminders_sent_once_per_channel unique (subscription_id, kind, target_date, channel);

/* Emails the old daily route already sent for upcoming dates, so nobody gets
   the same email twice on the day this goes live. */
insert into public.reminders_sent (user_id, subscription_id, kind, target_date, channel)
select distinct
  l.user_id,
  l.subscription_id,
  (case l.reminder_type when 'trial_expiry' then 'trial' else 'renewal' end) || '_' || l.offset_days || 'd',
  l.target_date,
  'email'
from public.reminder_dispatch_logs l
where l.status = 'sent'
  and l.target_date >= current_date - 1
  and l.offset_days between 0 and 999
on conflict do nothing;
