# Sweep: Production Readiness

Checklist for the live app at `https://sweep-subs.vercel.app`. A ticked box was
checked on **14 December 2026** against `main` at `6ff1d63`. An empty box has not
been checked, or failed (the note says which).

## Open problems

1. **Email reminders have never been delivered.** `reminders_sent` holds no
   `email` rows. Set a new `GMAIL_APP_PASSWORD` (a Google app password) in Vercel
   Production and redeploy. There is no `RESEND_API_KEY`, so nothing falls back.
2. **Leaked password protection is off** in Supabase Auth
   ([how to turn it on](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)).
   Supabase also advises enabling more MFA methods.

## 1. Environment variables (Vercel)

Never paste values into the repo or a chat. Variables apply only to new deployments.

| Variable | Used for | In Production |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Accounts and data | [x] |
| `SUPABASE_SERVICE_ROLE_KEY` | Reminder cron (server only) | [x] |
| `NEXT_PUBLIC_SITE_URL` | Canonical links, share image, sitemap | [x] |
| `NEXT_PUBLIC_APP_URL` | Links in emails and auth callbacks | [x] |
| `NEXT_PUBLIC_GOOGLE_AUTH` | Shows "Continue with Google" | [x] |
| `NEXT_PUBLIC_EMAIL_LINKS` | Shows magic-link sign-in; needs SMTP in Supabase | not set |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | Email reminders | [ ] set, but not delivering |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Email fallback | not set |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web push | [x] |
| `CRON_SECRET` | Protects `/api/cron/reminders` | [x] |

`Vapidpvtkey` is an old, misnamed copy of `VAPID_PRIVATE_KEY` that `src/lib/env.ts`
still accepts. Remove both together once push is confirmed on the correct name.

- [x] `.env` and `.env.local` are ignored by git.

## 2. Deployment (Vercel project `sweep`)

- [x] Framework Next.js; production deploys from `main` through the GitHub integration.
- [x] Node `24.x`, region `bom1`.
- [x] GitHub Actions runs lint, typecheck, tests and build on pull requests.
- [x] Latest production deployment is READY.

## 3. Database (Supabase)

- [x] The 22 files in `supabase/migrations/` are applied. `profile_annual_benchmarks`
  is recorded under a different version number in production.
- [x] Row level security is on for all 9 public tables, each with per-user policies.
- [x] The hourly `sweep-push-reminders-hourly` job is active with no failed runs in 3 days.
- [ ] Auth Site URL, redirect URLs (`/auth/callback`) and email templates point at
  `https://sweep-subs.vercel.app`.

## 4. Sign-in

- [ ] Password sign-up and sign-in.
- [ ] Continue with Google.
- [ ] The session survives a reload; Sign out ends it.
- [ ] Bring in: signing in on a browser with Guest subscriptions offers to copy them.
- [ ] An Annual benchmark set while signed in survives a reload.

## 5. Guest use and front end (checked at 375px wide)

- [x] Home, Subscriptions, Insights, Settings and Login load with no sideways scrolling.
- [x] Adding a subscription works and survives a reload; the save notice says no
  reminder will come without sign-in.
- [x] Theme choice survives a reload.
- [x] `manifest.json`, `manifest.webmanifest`, `sw.js` and the PNG icons return 200;
  the service worker registers.
- [x] Security headers present: CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`,
  Referrer-Policy.
- [x] Touch targets are at least 44px on the four main pages. Exceptions: two
  checkboxes on Settings (20px box) and the GitHub feedback link (42px tall).

## 6. Reminders

- [x] Push reminders are being sent.
- [ ] Email reminders are being sent (see Open problems).
- [x] `/api/cron/reminders` returns 401 without the secret.
- [x] One reminder per subscription, date and channel (database constraint).
- [ ] A phone receives a push and opening it focuses Sweep.

## 7. Backup and restore

- [x] Full JSON and CSV Table download and include the subscriptions.
- [x] A broken JSON file shows an error without crashing.
- [ ] Restoring a valid backup brings the subscriptions back (unit tests only).

## 8. When something breaks

- Build logs: Vercel, then Deployments.
- Runtime errors: Vercel, then Observability. On 14 December the only one in 7 days
  was a Node `url.parse()` deprecation warning from the reminder cron.
- Database and auth logs: Supabase, then Logs.
- Rollback: Vercel, then Deployments, pick the last good one, Instant Rollback.
  Rolling back does not undo database migrations.
