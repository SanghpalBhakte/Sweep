# Glossary

Domain terms used in Sweep's code and UI. Keep names in code consistent with these.

## Reminders

**Reminder**: one message telling a person that a subscription renews, or a free trial ends, on a given date. It has a kind (`renewal_3d`, `trial_0d`: what it is and how many days before) and goes out once per **Channel**.

**Reminder days**: how many days before a renewal or trial end a person is reminded. A subscription's own `reminder_offsets` win over the profile's `default_reminder_days`. When neither is set, the default is **3 and 1 days** (`DEFAULT_REMINDER_DAYS`, the same as the database default). The day itself always counts.

**Reminder schedule**: the module that decides which Reminders are due for a person right now (`dueReminders` in `src/lib/reminders/schedule.ts`). Nothing goes out before 9 AM in the person's own timezone, or when they turned reminders off. Every Channel uses it.

**Channel**: a way a Reminder reaches someone: `push` (phone or browser, needs a device turned on) or `email` (needs an address and a mail provider on the server).

**Sent log**: `reminders_sent`, one row per Reminder per Channel. A run claims the row before sending and gives it back if sending fails, so the hourly run retries and nobody gets the same Reminder twice.

**Bell alert**: what the in-app bell shows (`deriveAppAlerts`): everything renewing or ending in the next 7 days, plus up to 2 days overdue. It is not a Reminder: it answers "what should I look at this week", not "what to send today".

_Avoid_: "notification" for a Reminder (a notification is only the push Channel's delivery), "dispatch log" (the old `reminder_dispatch_logs` table is no longer written).
