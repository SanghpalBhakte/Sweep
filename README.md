# Sweep

A small web app that keeps all your subscriptions in one list and reminds you before something renews or a free trial ends.

**Try it:** https://sweep-subs.vercel.app (free; sign in only if you want reminders)

![Sweep](public/og-image.png)

## What it does

- One list of everything you pay for again and again: streaming, apps, phone plans, trials
- Your monthly total as one number, plus a yearly view
- A reminder before a renewal or a free trial ends (with a free account)
- Add things by hand or pull them from a bank statement
- Works on your phone and can be installed like an app

## When does a free trial end?

If you enter a trial end date, Sweep uses it. If you only know when you’ll be charged, it uses that date instead. The overview, trial review and calendar export all [use the same rule](src/lib/utils/dates.ts).

## How it's built

Next.js 15 (App Router) with TypeScript and Tailwind CSS v4. Supabase for sign-in and the database, with row level security so each person only sees their own data. Web Push for reminders. Vitest for the tests on the money and date maths. GitHub Actions runs the checks and Vercel deploys.

I choose what goes into Sweep, design the screens and check the changes by hand. Claude Code writes the app and its automated tests.

## Run it locally

```bash
git clone https://github.com/SanghpalBhakte/Sweep.git
cd Sweep
npm install
cp .env.example .env.local   # fill in your own keys
npm run dev
```

Then open http://localhost:3000.

## Checks

```bash
npm run typecheck
npm run lint
npm test
```

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs the same three on every push and pull request. Vercel builds a preview for each pull request and deploys `main` to production.

## Environment variables

Set these in `.env.local` for local work and in the Vercel project settings for deploys:

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`: Supabase project
- `SUPABASE_SERVICE_ROLE_KEY`: server-side only, used to send reminders
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`: Web Push
- `RESEND_API_KEY`: emails
- `CRON_SECRET`: protects `/api/cron/reminders`

More on where each one is used in [`docs/ENVIRONMENT_SECURITY.md`](docs/ENVIRONMENT_SECURITY.md).

## More docs

- [Privacy policy](docs/PRIVACY_POLICY.md)
- [Production readiness checklist](docs/PRODUCTION_READINESS.md)
- [Database setup](supabase/README.md)
