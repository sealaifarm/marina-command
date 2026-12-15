# Setting up Marina Command (Supabase + Resend + Vercel)

Without the Supabase environment variables the app runs as a local demo with sample data.
With them it becomes the real multi-marina product.

## 1. Supabase
1. Create a project at https://supabase.com.
2. **SQL editor** → paste and run each file in `supabase/migrations/`, in order (`0001`, `0002`, `0003`, `0004`). Run a new one whenever it is added; each is safe to run once on a live project.
3. **Authentication → URL configuration**
   - Site URL: your production URL (for example `https://marina-command.vercel.app`)
   - Redirect URLs: add `https://YOUR-DOMAIN/**`, `http://localhost:5173/**` and `http://localhost:3000/**`
   - **Authentication → Emails → Templates**: paste the branded emails from `supabase/templates/` (see the README there).
4. **Authentication → Providers → Email**: leave email sign-up on and keep **"Confirm email" on**. The member app links a login to a member record by email, and only does so once the email is confirmed.
5. **Project settings → API**: copy the Project URL, the `anon` public key and the `service_role` key.

## 2. Resend
1. Create an account at https://resend.com and **verify your sending domain**.
2. Create an API key.
3. Recommended: send Supabase's own emails (confirm sign-up, reset password) through Resend too:
   Supabase **Authentication → Emails → SMTP settings** → host `smtp.resend.com`, port `465`, user `resend`, password = your Resend API key, sender = an address on your verified domain.

## 3. Vercel
1. Push this repository to GitHub and import it in Vercel (framework: Vite, defaults are fine).
2. **Settings → Environment Variables** (Production and Preview):

| Name | Value |
|---|---|
| `VITE_SUPABASE_URL` | Supabase Project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon public key |
| `SUPABASE_URL` | Supabase Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service_role key (server only, never in the browser) |
| `RESEND_API_KEY` | Resend API key |
| `RESEND_FROM` | e.g. `Marina Command <invites@yourdomain.com>` |
| `APP_URL` | Your production URL, used in invitation links and emails |
| `CRON_SECRET` | Any long random string. Vercel sends it with the daily reminder job so nobody else can run it |

3. Deploy. Every push to `main` redeploys.
4. **Daily reminders**: `vercel.json` schedules `/api/cron-reminders` once a day (14:00 UTC). It emails members whose insurance or registration is about to run out or has expired, and sends the marina's managers a short summary. It needs `CRON_SECRET` set.

## 4. Local development
```bash
cp .env.example .env.local   # fill in the values
npm install
npx vercel dev               # runs the site and the /api functions together on http://localhost:3000
```
`npm run dev` also works, but invitations need the `/api` functions, which only `vercel dev` (or a deployment) provides.

## How it works
- **Marinas** are separate tenants. Every row of operational data carries a `marina_id`, and row-level security only lets active members of that marina read or change it.
- **Sign up** (Get started) creates an account and a marina; that person is its first Manager.
- **Invitations**: a manager invites someone from Settings → Users & Access. Resend emails a link to `/join`, where the person creates their account (or logs in) and joins the marina with the role and pages the manager chose.
- **Permissions**: roles and page access live on the membership. Only managers can open Settings, invite, or change someone's access. A marina always keeps at least one manager.
- **Live updates**: changes made by one staff member show up for everyone at that marina without refreshing.
- **Members (slip holders)** log in at `/member`. They never read the marina's data directly: a handful of database functions return only their own slip, boats, service, documents and requests, without staff notes. Staff invite a member from the member's drawer (Member app); with "Members can sign up on their own" turned on in Settings → Preferences, a member whose confirmed email matches their record can also sign up.
- **Page access is enforced by the database**: a staff member who can't open a page can't read or change that page's data either, even outside the app.
- **Files** (insurance certificates, photos) go to a private storage bucket, `marina-files`, created by migration `0003`. Members can only reach their own folder.
- **Dry stack** (migration `0004`): boats marked as in the dry stack get a rack spot. Members ask for a launch in the app (only for their own rack boats, one per boat per day), can cancel it until it is launched, and can tell the crew they are heading back. Staff run the day from Dry Stack → Launches; every launch keeps its times for the log.
- **Emails**: member invitations, work order updates shared with a member (members can turn these off in their profile) and document reminders all go through Resend.

## Tests
```bash
npm test
```
Runs the database tests (the migrations on an in-memory Postgres, checking who can read and change what) and the price calculator tests.
