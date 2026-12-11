# Glossary

Domain terms used in Sweep's code and UI. Keep names in code consistent with these.

## Reminders

**Reminder**: one message telling a person that a subscription renews, or a free trial ends, on a given date. It has a kind (`renewal_3d`, `trial_0d`: what it is and how many days before) and goes out once per **Channel**.

**Reminder days**: how many days before a renewal or trial end a person is reminded. Each subscription keeps its own (`reminder_offsets`), and those are what count. The days in Settings (`default_reminder_days`) are where every new subscription starts, from the form, quick add or a Statement import; after changing them, Settings offers to use them for the subscriptions on other days. When nothing is set, the default is **3 and 1 days** (`DEFAULT_REMINDER_DAYS`, the same as the database default). The day itself always counts.

**Reminder preferences**: whether a person is reminded at all, about renewals, about trials, and their Reminder days for new subscriptions (`reminderPreferences` in `src/lib/reminders/preferences.ts`). Settings edits them in `ReminderSettings`; the bell reads them too.

**Reminder schedule**: the module that decides which Reminders are due for a person right now (`dueReminders` in `src/lib/reminders/schedule.ts`). Nothing goes out before 9 AM in the person's own timezone, or when they turned reminders off. Every Channel uses it.

**Channel**: a way a Reminder reaches someone: `push` (phone or browser, needs a device turned on) or `email` (needs an address and a mail provider on the server).

**Sent log**: `reminders_sent`, one row per Reminder per Channel. A run claims the row before sending and gives it back if sending fails, so the hourly run retries and nobody gets the same Reminder twice.

**Bell alert**: what the in-app bell shows (`deriveAppAlerts`): everything renewing or ending in the next 7 days, plus up to 2 days overdue. It is not a Reminder: it answers "what should I look at this week", not "what to send today".

_Avoid_: "notification" for a Reminder (a notification is only the push Channel's delivery), "dispatch log" (the old `reminder_dispatch_logs` table is no longer written).

## Money

**Monthly cost**: what a subscription costs per month whatever its billing cycle (a yearly plan is a twelfth, a 28-day plan is scaled to an average month). Always worked out from amount and cycle by `monthlyCost` in `src/lib/subscriptions/cost.ts`. The stored `monthly_amount` column is only kept for sorting.

**Charge**: one payment on one date, for the full amount of a billing cycle. `chargesBetween` lists the real charges in a date range, so a weekly plan shows up every week.

**Your part**: what a split subscription costs you after friends pay their shares (`shareSummary(...).yourPart`). Every money total (monthly total, categories, biggest costs, next 7 days, kill list) uses your part. A subscription's own row shows the full price.

**Display currency**: the currency a person sees totals in (`currency_preference`). A subscription with no saved currency is treated as already being in it.

_Avoid_: "run-rate", "normalized amount" for Monthly cost.

## Statement import

**Statement import**: reading a bank or card statement (CSV, Excel or PDF) in the browser and suggesting the subscriptions in it. Files are never uploaded. The whole pipeline sits in `src/lib/import/statement.ts`; the import page only holds screen state.

**Batch**: the rows of one account or card from a statement (or the whole file when it holds one account), with the column mapping suggested for them. A file that mixes cards is imported one batch at a time.

**Format memory**: the statement layouts a person has confirmed before (columns and bank name), so the next file from the same bank skips the mapping step. Kept in localStorage (`browserFormatMemory`); tests use `inMemoryFormatMemory`.

**Candidate**: a recurring payment found in a statement that looks like a subscription. One already in the person's list is still shown but left unticked, so it is never added twice.

_Avoid_: "saved mapping" or "statement mapping memory" for Format memory.

## Storage

**Guest**: someone using Sweep without signing in. Everything they save stays in this browser.

**Subscription store**: where one person's subscriptions, categories, payment methods and profile live (`SubscriptionStore` in `src/lib/subscriptions/store/`). There are two: the Guest store (this browser only) and the account store (Supabase). `storeFor` picks one when sign-in is known, so no other code asks "guest or signed in?". Reads never throw: offline, they return the Device copy. Writes throw when they didn't save.

**Device copy**: what the account store keeps in this browser for offline reads, under keys holding the person's id (`sweep_account_<id>_…`). It is never mixed with Guest data: signing in leaves Guest data alone, and signing out removes only the Device copy.

_Avoid_: "local mode" or "offline mode" for Guest, "cache" for Guest data (a Guest's browser copy is the only copy).
