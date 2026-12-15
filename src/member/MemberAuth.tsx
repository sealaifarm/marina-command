import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { AuthLayout, EMAIL_RE, PasswordField, Sent } from "../pages/public/Login";
import { signIn, useSession } from "../lib/auth";
import { isCloud, supabase } from "../lib/supabase";
import { demoFindMember, demoMember, demoSampleEmail, setDemoMember } from "./api";

const QUOTE = { title: "Your slip, your boat, your marina.", text: "Report an issue, follow service work, keep insurance up to date. All from your phone." };

/** Member log in (slip holders). Staff use /login. */
export function MemberLogin() {
  const nav = useNavigate();
  const session = useSession();
  const [email, setEmail] = useState(() => (isCloud ? "" : demoSampleEmail() ?? ""));
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (isCloud && session) return <Navigate to="/member" replace />;
  if (!isCloud && demoMember()) return <Navigate to="/member" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) return setError("Please enter a valid email address.");
    if (!isCloud) {
      const id = demoFindMember(email);
      if (!id) return setError(`No sample member has that email. Try ${demoSampleEmail() ?? "one from the Members page"}.`);
      setDemoMember(id);
      return nav("/member", { replace: true });
    }
    if (!password) return setError("Please enter your password.");
    setBusy(true);
    const err = await signIn(email.trim(), password);
    setBusy(false);
    if (err) return setError(err);
    nav("/member", { replace: true });
  }

  return (
    <AuthLayout quote={QUOTE}>
      <form className="auth-form" onSubmit={submit} noValidate>
        <h1>Member log in</h1>
        <p className="auth-sub">For slip holders. See your slip, follow service on your boat and keep your documents up to date.</p>
        {error && <div className="alert red auth-alert">{error}</div>}
        {!isCloud && <div className="alert blue auth-alert" style={{ fontWeight: 500 }}>This is the sample marina. Any sample member's email works, no password needed.</div>}
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" type="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(""); }} autoComplete="email" autoFocus />
        </div>
        {isCloud && <PasswordField value={password} onChange={(v) => { setPassword(v); setError(""); }} />}
        {isCloud && <Link to="/forgot-password" className="auth-forgot">Forgot your password?</Link>}
        <button type="submit" className="btn primary lg block" disabled={busy}>{busy ? "One moment…" : "Log in"} {!busy && <ArrowRight />}</button>
        {isCloud && <p className="auth-switch">First time here? <Link to="/member/signup">Create your member account</Link></p>}
        <p className="auth-switch" style={{ marginTop: -6 }}>Work at a marina? <Link to="/login">Staff log in</Link></p>
      </form>
    </AuthLayout>
  );
}

/**
 * Members create their own login with the email their marina has on file.
 * Once they confirm the email, the account links to their membership (claim_memberships in the database).
 */
export function MemberSignup() {
  const session = useSession();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  if (!isCloud) return <Navigate to="/member/login" replace />;
  if (session) return <Navigate to="/member" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Please enter your name.");
    if (!EMAIL_RE.test(email.trim())) return setError("Please enter a valid email address.");
    if (password.length < 8) return setError("Your password needs at least 8 characters.");
    setBusy(true);
    const { data, error: err } = await supabase!.auth.signUp({
      email: email.trim(), password,
      options: { data: { full_name: name.trim(), account: "member" }, emailRedirectTo: `${window.location.origin}/member` },
    });
    setBusy(false);
    if (err) return setError(/registered|exists/i.test(err.message) ? "There's already an account with this email. Please log in." : err.message);
    if (!data.session) setSent(true);
  }

  if (sent) return <AuthLayout quote={QUOTE}><Sent back="/member/login" title="Check your email" text={<>We sent a link to <b>{email}</b>. Click it to confirm your email and open your member account.</>} /></AuthLayout>;

  return (
    <AuthLayout quote={QUOTE}>
      <form className="auth-form" onSubmit={submit} noValidate>
        <h1>Create your member account</h1>
        <p className="auth-sub">Use the email your marina has on file for you. We'll find your slip and boat once you confirm it.</p>
        {error && <div className="alert red auth-alert">{error}</div>}
        <div className="field"><label htmlFor="name">Your name</label><input id="name" value={name} onChange={(e) => { setName(e.target.value); setError(""); }} autoComplete="name" autoFocus /></div>
        <div className="field"><label htmlFor="email">Email</label><input id="email" type="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(""); }} autoComplete="email" /></div>
        <PasswordField value={password} onChange={(v) => { setPassword(v); setError(""); }} isNew label="Choose a password" />
        <button type="submit" className="btn primary lg block" disabled={busy}>{busy ? "One moment…" : "Create my account"} {!busy && <ArrowRight />}</button>
        <p className="auth-switch">Already have an account? <Link to="/member/login">Log in</Link></p>
      </form>
    </AuthLayout>
  );
}
