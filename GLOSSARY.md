# Glossary

Domain terms used in Sweep's code and UI. Keep names in code consistent with these.

## Reminders

**Reminder**: one message telling a person that a subscription renews, or a free trial ends, on a given date. It has a kind (`renewal_3d`, `trial_0d`: what it is and how many days before) and goes out once per **Channel**.

**Reminder days**: how many days before a renewal or trial end a person is reminded. Each subscription keeps its own (`reminder_offsets`), and those are what count. The days in Settings (`default_reminder_days`) are where every new subscription starts, from the form, quick add or a Statement import; after changing them, Settings offers to use them for the subscriptions on other days. When nothing is set, the default is **3 and 1 days** (`DEFAULT_REMINDER_DAYS`, the same as the database default). The day itself always counts.

**Reminder preferences**: whether a person is reminded at all, about renewals, about trials, and their Reminder days for new subscriptions (`reminderPreferences` in `src/lib/reminders/preferences.ts`). Settings edits them in `ReminderSettings`; the bell reads them too.

**Reminder schedule**: the module that decides which Reminders are due for a person right now (`dueReminders` in `src/lib/reminders/schedule.ts`). Nothing goes out before 9 AM in the person's own timezone, or when they turned reminders off. Every Channel uses it.

**Channel**: a way a Reminder reaches someone: `push` or `email`. A Channel belongs to the person, not to the browser they are using: push is on when any of their devices has it turned on (each such device gets the Reminder), email when they have an address and the server has a mail provider.

**Calendar event**: a file a person adds to their own calendar app, which then alerts them before a renewal or a **Trial end**. It is how a **Guest** can be reminded. Sweep sends nothing for it, so it is neither a **Reminder** nor a **Channel**, and leaves no **Sent log** row.

**Reminder status**: whether Sweep will remind a person about one subscription, shown before and after it is saved. It says a **Reminder** will come only when their **Reminder preferences** cover that kind and a **Channel** is on; otherwise it says why not (a **Guest**, reminders off, no Channel). It is not the **Reminder schedule**, which decides what is due now.

**Sent log**: `reminders_sent`, one row per Reminder per Channel. A run claims the row before sending and gives it back if sending fails, so the hourly run retries and nobody gets the same Reminder twice.

**Bell alert**: what the in-app bell shows (`deriveAppAlerts`): everything renewing or ending in the next 7 days, plus up to 2 days overdue. It is not a Reminder: it answers "what should I look at this week", not "what to send today".

_Avoid_: "alert status" or "reminder state" for Reminder status, "calendar Channel" for a Calendar event, "notification" for a Reminder (a notification is only the push Channel's delivery), "dispatch log" (the old `reminder_dispatch_logs` table is no longer written).

## Subscriptions

**Status**: where a subscription stands: Active, Paused, Canceled or Archived. Only Active ones count in totals, **Could cancel** and savings.

**Rating**: the person's own judgement of what a subscription is worth to them: Essential, Useful, Rarely used or **Planning to cancel**. It is independent of **Status**: a Canceled subscription keeps its Rating.

**Planning to cancel**: the **Rating** for a subscription the person intends to cancel. It is an intent, not an outcome: only a **Status** of Canceled records that it was cancelled, and savings are described as what they would save until then.

**Could cancel**: the Active subscriptions rated Rarely used or **Planning to cancel**, the ones worth a look for savings.

**Free trial**: a period before the first **Charge** when a subscription costs nothing. It ends on its **Trial end**, which is also the day of that first Charge.

**Trial end**: the day a **Free trial** stops being free and its first **Charge** is taken. A ticked trial is still a trial when no separate end date was given: it ends on its first Charge.

**Trial outcome**: what happened when a **Free trial** reached its **Trial end**: **Kept** (it carries on as an Active subscription, renewing every cycle) or **Cancelled** (its **Status** becomes Canceled). Until the person records one, the trial is shown as ended and asks which, never as overdue; Sweep never records an outcome for them, but totals count the likely Charge as if Kept.

_Avoid_: "overdue" for a trial past its Trial end with no Trial outcome; "cancel candidate", "marked to cancel" or "flagged" for Planning to cancel; "kill list" for Could cancel; "value tier" for Rating.

## Money

**Monthly equivalent**: what a subscription costs per month whatever its billing cycle (a yearly plan is a twelfth, a 28-day plan is scaled to an average month). It is not what is charged each month: that is the **Charge**s in the month. Always worked out from amount and cycle by `monthlyCost` in `src/lib/subscriptions/cost.ts`. The stored `monthly_amount` column is only kept for sorting.

**Charge**: one payment on one date, for the full amount of a billing cycle. `chargesBetween` lists the real charges in a date range, so a weekly plan shows up every week.

**Your part**: what a split subscription costs you after friends pay their shares (`shareSummary(...).yourPart`). Every money total (Monthly equivalent, categories, biggest costs, next 7 days, Could cancel) uses your part. A subscription's own row shows the full price.

**Display currency**: the currency a person sees totals in (`currency_preference`). A subscription with no saved currency is treated as already being in it.

_Avoid_: "Monthly cost", "run-rate", "normalized amount" for Monthly equivalent.

## Statement import

**Statement import**: reading a bank or card statement (CSV, Excel or PDF) in the browser and suggesting the subscriptions in it. Files are never uploaded. The whole pipeline sits in `src/lib/import/statement.ts`; the import page only holds screen state.

**Batch**: the rows of one account or card from a statement (or the whole file when it holds one account), with the column mapping suggested for them. A file that mixes cards is imported one batch at a time.

**Format memory**: the statement layouts a person has confirmed before (columns and bank name), so the next file from the same bank skips the mapping step. Kept in localStorage (`browserFormatMemory`); tests use `inMemoryFormatMemory`.

**Statement currency**: the currency a statement's amounts are in, read from the file itself (a currency column, currency signs, or Indian payment rails such as UPI and NEFT meaning INR). Each **Candidate** keeps it. The **Display currency** is used only when the file gives no sign of its own.

**Candidate**: a recurring payment found in a statement that looks like a subscription. One already in the person's list is still shown but left unticked, so it is never added twice.

_Avoid_: "saved mapping" or "statement mapping memory" for Format memory.

## Storage

**Guest**: someone using Sweep without signing in. Everything they save stays in this browser.

**Bring in**: copying a **Guest**'s subscriptions into an account, offered (never done silently) the first time someone signs in on a browser holding Guest data. It is offered once per account on that browser. A subscription whose name matches one the account already has (the same loose match as for a **Candidate**) is skipped and named, so nothing is counted twice. Once every copied subscription has saved, the Guest copy is removed; if any fails, nothing is. Without Bring in, an account never sees Guest data, so its **Reminders** cover only what the account holds.

**Subscription store**: where one person's subscriptions, categories, payment methods and profile live (`SubscriptionStore` in `src/lib/subscriptions/store/`). There are two: the Guest store (this browser only) and the account store (Supabase). `storeFor` picks one when sign-in is known, so no other code asks "guest or signed in?". Reads never throw: offline, they return the Device copy. Writes throw when they didn't save.

**Device copy**: what the account store keeps in this browser for offline reads, under keys holding the person's id (`sweep_account_<id>_…`). It is never mixed with Guest data: signing in leaves Guest data alone, and signing out removes only the Device copy.

_Avoid_: "migrate", "merge" or "sync" for Bring in; "local mode" or "offline mode" for Guest, "cache" for Guest data (a Guest's browser copy is the only copy).
