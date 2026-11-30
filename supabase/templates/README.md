# Supabase email templates

Supabase sends only two emails for Marina Command. Staff invitations are sent by the app itself through Resend (`api/_lib.ts`), so the Supabase invite template is never used. Magic link, change email and reauthentication aren't used by the app either.

| Supabase template | Subject | File | Link opens |
|---|---|---|---|
| Confirm signup | `Confirm your email` | `confirmation.html` | `/` (signed in) |
| Reset password | `Reset your password` | `recovery.html` | `/reset-password` |

## Where to paste them

Supabase dashboard → **Authentication → Emails → Templates**. For each one: pick the template tab, paste the subject, switch the body to **Source**, replace everything with the file's contents, and **Save**.

## URL settings

**Authentication → URL Configuration**

- **Site URL**: the production address, e.g. `https://marina-command-iota.vercel.app` (no trailing slash). The logo in the emails loads from `{{ .SiteURL }}/logo-dark.png`, so this must be the live site.
- **Redirect URLs**:
  - `https://marina-command-iota.vercel.app/**`
  - `http://localhost:5173/**`
  - `http://localhost:3000/**`
  - Add a custom domain here too when you have one.

## Sending

Use custom SMTP, since Supabase's built-in sender is heavily rate limited and may not allow custom templates. **Authentication → Emails → SMTP Settings**: host `smtp.resend.com`, port `465`, user `resend`, password = your Resend API key, sender = an address on your verified domain (sender name `Marina Command`).
