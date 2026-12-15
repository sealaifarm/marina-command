import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Eye, EyeOff, MailCheck } from "lucide-react";
import { requestPasswordReset, signIn, signUp, updatePassword, useSession } from "../../lib/auth";
import { isCloud, sb } from "../../lib/supabase";
import "./public.css";

export const EMAIL_RE = /^\S+@\S+\.\S+$/;

export function AuthLayout({ children, quote }: { children: ReactNode; quote?: { title: string; text: string } }) {
  return (
    <div className="pub auth">
      <div className="auth-form-side">
        <div className="auth-top">
          <Link to="/welcome" className="pub-brand"><img src="/logo.png" alt="" />Marina Command</Link>
          <Link to="/welcome" className="btn ghost sm"><ArrowLeft />Back to site</Link>
        </div>
        {children}
        <div className="auth-foot">© {new Date().getFullYear()} Marina Command</div>
      </div>
      <div className="auth-image-side" style={{ backgroundImage: "url(/login-hero.webp)" }}>
        <div className="auth-quote">
          <h2>{quote?.title ?? "Every slip, every boat, every arrival."}</h2>
          <p>{quote?.text ?? "All in one calm place, from the office to the end of the dock."}</p>
        </div>
      </div>
    </div>
  );
}

export function PasswordField({ value, onChange, isNew, error, label = "Password" }: { value: string; onChange: (v: string) => void; isNew?: boolean; error?: boolean; label?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className={error ? "field error" : "field"}>
      <label htmlFor="password">{label}</label>
      <div className="auth-pass">
        <input id="password" type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)}
          autoComplete={isNew ? "new-password" : "current-password"} placeholder={isNew ? "At least 8 characters" : ""} />
        <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}>{show ? <EyeOff /> : <Eye />}</button>
      </div>
    </div>
  );
}

export function Sent({ title, text, back = "/login" }: { title: string; text: ReactNode; back?: string }) {
  return (
    <div className="auth-form">
      <div className="auth-sent-icon"><MailCheck /></div>
      <h1>{title}</h1>
      <p className="auth-sub">{text}</p>
      <p className="auth-switch"><Link to={back}>Back to log in</Link></p>
    </div>
  );
}

/* ================= LOG IN / GET STARTED ================= */
export default function Login({ mode = "login" }: { mode?: "login" | "signup" }) {
  const nav = useNavigate();
  const loc = useLocation();
  const from = (loc.state as { from?: string } | null)?.from;
  const signup = mode === "signup";
  const session = useSession();

  const [marina, setMarina] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmSent, setConfirmSent] = useState(false);

  useEffect(() => { setError(""); setConfirmSent(false); }, [mode]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (signup && !marina.trim()) return setError("Please enter your marina's name.");
    if (signup && !name.trim()) return setError("Please enter your name.");
    if (!EMAIL_RE.test(email.trim())) return setError("Please enter a valid email address.");
    if (password.length < (signup ? 8 : 1)) return setError(signup ? "Your password needs at least 8 characters." : "Please enter your password.");
    setBusy(true);
    if (signup) {
      const r = await signUp({ marina: marina.trim(), name: name.trim(), email: email.trim(), password });
      setBusy(false);
      if (r.error) return setError(r.error);
      if (r.needsConfirm) return setConfirmSent(true);
    } else {
      const err = await signIn(email.trim(), password);
      setBusy(false);
      if (err) return setError(err);
    }
    nav(from && from !== "/login" ? from : "/", { replace: true });
  }

  if (session) return <Navigate to={from || "/"} replace />;
  if (confirmSent) {
    return (
      <AuthLayout>
        <Sent title="Check your email" text={<>We sent a link to <b>{email}</b>. Click it to confirm your account and open {marina || "your marina"}.</>} />
      </AuthLayout>
    );
  }

  const err = (cond: boolean) => (error && cond ? "field error" : "field");
  const clear = () => setError("");

  return (
    <AuthLayout>
      <form className="auth-form" onSubmit={submit} noValidate>
        <h1>{signup ? "Start your free trial" : "Welcome back"}</h1>
        <p className="auth-sub">
          {signup ? "Try Marina Command free for 7 days. No card needed." : "Log in to see what's happening at your marina today."}
        </p>

        {error && <div className="alert red auth-alert">{error}</div>}

        {signup && (
          <>
            <div className={err(!marina.trim())}>
              <label htmlFor="marina">Marina name</label>
              <input id="marina" value={marina} onChange={(e) => { setMarina(e.target.value); clear(); }} placeholder="e.g. Harbor Point Marina" autoFocus />
            </div>
            <div className={err(!name.trim())}>
              <label htmlFor="name">Your name</label>
              <input id="name" value={name} onChange={(e) => { setName(e.target.value); clear(); }} autoComplete="name" />
            </div>
          </>
        )}
        <div className={err(!EMAIL_RE.test(email.trim()))}>
          <label htmlFor="email">Email</label>
          <input id="email" type="email" value={email} onChange={(e) => { setEmail(e.target.value); clear(); }} autoComplete="email" placeholder="you@yourmarina.com" autoFocus={!signup} />
        </div>
        <PasswordField value={password} onChange={(v) => { setPassword(v); clear(); }} isNew={signup} error={!!error && password.length < (signup ? 8 : 1)} />
        {!signup && isCloud && <Link to="/forgot-password" className="auth-forgot">Forgot your password?</Link>}

        <button type="submit" className="btn primary lg block" disabled={busy}>
          {busy ? "One moment…" : signup ? "Create my account" : "Log in"} {!busy && <ArrowRight />}
        </button>

        <p className="auth-switch">
          {signup ? (
            <>Already have an account? <Link to="/login">Log in</Link></>
          ) : (
            <>New to Marina Command? <Link to="/get-started">Start a free trial</Link></>
          )}
        </p>
        {!signup && <p className="auth-switch" style={{ marginTop: -6 }}>Keep your boat at a marina? <Link to="/member/login">Member log in</Link></p>}
      </form>
    </AuthLayout>
  );
}

/* ================= FORGOT / RESET PASSWORD ================= */
export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) return setError("Please enter a valid email address.");
    setBusy(true);
    const err = await requestPasswordReset(email.trim());
    setBusy(false);
    if (err) return setError(err);
    setSent(true);
  }
  return (
    <AuthLayout>
      {sent ? (
        <Sent title="Check your email" text={<>If there's an account for <b>{email}</b>, you'll get a link to choose a new password.</>} />
      ) : (
        <form className="auth-form" onSubmit={submit} noValidate>
          <h1>Forgot your password?</h1>
          <p className="auth-sub">Enter your email and we'll send you a link to choose a new one.</p>
          {error && <div className="alert red auth-alert">{error}</div>}
          <div className={error ? "field error" : "field"}>
            <label htmlFor="email">Email</label>
            <input id="email" type="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(""); }} autoComplete="email" autoFocus />
          </div>
          <button type="submit" className="btn primary lg block" disabled={busy}>{busy ? "One moment…" : "Send link"}</button>
          <p className="auth-switch"><Link to="/login">Back to log in</Link></p>
        </form>
      )}
    </AuthLayout>
  );
}

export function ResetPassword() {
  const nav = useNavigate();
  const session = useSession();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setError("Your password needs at least 8 characters.");
    setBusy(true);
    const err = await updatePassword(password);
    setBusy(false);
    if (err) return setError(err);
    nav("/", { replace: true });
  }
  return (
    <AuthLayout>
      {session === null ? (
        <Sent title="This link has expired" text={<>Reset links only work once and for a short time. <Link to="/forgot-password">Send a new link</Link>.</>} />
      ) : (
        <form className="auth-form" onSubmit={submit} noValidate>
          <h1>Choose a new password</h1>
          <p className="auth-sub">You'll use it the next time you log in.</p>
          {error && <div className="alert red auth-alert">{error}</div>}
          <PasswordField value={password} onChange={(v) => { setPassword(v); setError(""); }} isNew label="New password" error={!!error} />
          <button type="submit" className="btn primary lg block" disabled={busy || session === undefined}>{busy ? "One moment…" : "Save password"}</button>
        </form>
      )}
    </AuthLayout>
  );
}

/* ================= JOIN A MARINA (from an invitation email) ================= */
interface InviteInfo { email: string; name: string; marinaName: string; marinaId: string; role: string; hasAccount: boolean; kind?: "staff" | "member" }

export function Join() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const nav = useNavigate();
  const session = useSession();
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [problem, setProblem] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) { setProblem("This invitation link is incomplete. Please use the link from your email."); return; }
    fetch(`/api/invitation?token=${encodeURIComponent(token)}`)
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "This invitation can't be used.");
        setInfo(j);
        setName(j.name || "");
      })
      .catch((e) => setProblem(e.message));
  }, [token]);

  const signedInAsInvitee = !!session && !!info && session.email.toLowerCase() === info.email.toLowerCase();

  async function accept(e: FormEvent) {
    e.preventDefault();
    if (!info) return;
    if (!info.hasAccount && !name.trim()) return setError("Please enter your name.");
    if (!signedInAsInvitee && password.length < (info.hasAccount ? 1 : 8)) return setError(info.hasAccount ? "Please enter your password." : "Your password needs at least 8 characters.");
    setBusy(true);
    try {
      if (info.hasAccount && !signedInAsInvitee) {
        const err = await signIn(info.email, password);
        if (err) throw new Error(err);
      }
      const { data } = await sb().auth.getSession();
      const res = await fetch("/api/accept-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {}) },
        body: JSON.stringify({ token, name: name.trim(), password: info.hasAccount ? undefined : password }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Something went wrong. Please try again.");
      if (!info.hasAccount) {
        const err = await signIn(info.email, password);
        if (err) throw new Error(err);
      }
      if (info.kind === "member") {
        localStorage.setItem("marina-command:member-marina", info.marinaId);
        nav("/member", { replace: true });
      } else {
        localStorage.setItem("marina-command:marina", info.marinaId);
        nav("/", { replace: true });
      }
      window.location.reload();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (!isCloud) return <Navigate to="/login" replace />;

  return (
    <AuthLayout>
      {problem ? (
        <Sent title="This invitation can't be used" text={<>{problem} Ask your manager to send a new invitation.</>} />
      ) : !info ? (
        <div className="auth-form"><p className="auth-sub">Opening your invitation…</p></div>
      ) : (
        <form className="auth-form" onSubmit={accept} noValidate>
          <h1>{info.kind === "member" ? "Your member account" : `Join ${info.marinaName}`}</h1>
          <p className="auth-sub">
            {info.kind === "member" ? <>{info.marinaName} invited you to their member app: your slip, service and documents in one place.{" "}</> : <>You've been invited as <b>{info.role}</b>.{" "}</>}
            {info.hasAccount ? "Log in to accept." : "Choose a password to get started."}
          </p>
          {error && <div className="alert red auth-alert">{error}</div>}
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" value={info.email} readOnly />
          </div>
          {!info.hasAccount && (
            <div className={error && !name.trim() ? "field error" : "field"}>
              <label htmlFor="name">Your name</label>
              <input id="name" value={name} onChange={(e) => { setName(e.target.value); setError(""); }} autoComplete="name" autoFocus />
            </div>
          )}
          {!signedInAsInvitee && (
            <PasswordField value={password} onChange={(v) => { setPassword(v); setError(""); }} isNew={!info.hasAccount} label={info.hasAccount ? "Password" : "Choose a password"} />
          )}
          <button type="submit" className="btn primary lg block" disabled={busy}>{busy ? "One moment…" : info.kind === "member" ? "Open my account" : `Join ${info.marinaName}`} {!busy && <ArrowRight />}</button>
        </form>
      )}
    </AuthLayout>
  );
}
