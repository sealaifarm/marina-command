import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, NavLink, Route, Routes, useNavigate } from "react-router-dom";
import { Check, FileText, Home, LogOut, User, Wrench } from "lucide-react";
import { useSession, signOut } from "../lib/auth";
import { isCloud } from "../lib/supabase";
import { Splash } from "../components/CloudGate";
import { claimMemberships, cloudApi, demoApi, demoMember, myMemberMarinas, setDemoMember, type MemberApi, type Portal } from "./api";
import { memberStatus } from "../lib/documents";
import { MemberHome } from "./Home";
import { MemberServicePage, MemberWorkOrder } from "./Service";
import { MemberDocuments } from "./Documents";
import { MemberProfile, MemberRequests } from "./Profile";
import "../pages/public/public.css";
import "./member.css";

interface MemberCtx {
  api: MemberApi;
  portal: Portal;
  reload: () => Promise<void>;
  toast: (text: string) => void;
  /** run an action, refresh, and say it worked (errors go back to the form) */
  act: (fn: () => Promise<void>, done?: string) => Promise<void>;
}
const Ctx = createContext<MemberCtx | null>(null);
export function useMember() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useMember outside the member app");
  return c;
}

const MARINA_KEY = "marina-command:member-marina";

/** Signed-in member: find their marina, then show the app. */
export default function MemberApp() {
  const session = useSession();
  const [link, setLink] = useState<{ api: MemberApi } | null>(null);
  const [problem, setProblem] = useState<"none" | "not-linked" | "error" | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isCloud) {
      const cid = demoMember();
      if (cid) setLink({ api: demoApi(cid) });
      return;
    }
    if (!session) return;
    (async () => {
      try {
        let list = await myMemberMarinas();
        if (!list.length) {
          await claimMemberships().catch(() => 0);
          list = await myMemberMarinas();
        }
        if (!list.length) return setProblem("not-linked");
        const saved = localStorage.getItem(MARINA_KEY);
        const pick = list.find((m) => m.marinaId === saved) ?? list[0];
        setLink({ api: cloudApi(pick.marinaId, pick.customerId) });
      } catch (e) {
        setError((e as Error).message);
        setProblem("error");
      }
    })();
  }, [session]);

  if (!isCloud) {
    if (!demoMember()) return <Navigate to="/member/login" replace />;
  } else {
    if (session === undefined) return <Splash text="Opening your marina…" />;
    if (session === null) return <Navigate to="/member/login" replace />;
  }
  if (problem === "not-linked") return <NotLinked email={session?.email ?? ""} />;
  if (problem === "error") return <GateMsg title="We couldn't open your account" text={`${error} Please refresh the page to try again.`} />;
  if (!link) return <Splash text="Opening your marina…" />;
  return <MemberShell api={link.api} />;
}

function MemberShell({ api }: { api: MemberApi }) {
  const [portal, setPortal] = useState<Portal | null>(null);
  const [error, setError] = useState("");
  const [toastText, setToastText] = useState("");
  const timer = useRef<number>();

  const reload = useCallback(async () => {
    try {
      setPortal(await api.portal());
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api]);

  useEffect(() => {
    void reload();
    // keep it fresh: every minute, and whenever they come back to the app
    const iv = window.setInterval(() => { if (document.visibilityState === "visible") void reload(); }, 60000);
    const vis = () => { if (document.visibilityState === "visible") void reload(); };
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("storage", vis);
    return () => { window.clearInterval(iv); document.removeEventListener("visibilitychange", vis); window.removeEventListener("storage", vis); };
  }, [reload]);

  const toast = useCallback((text: string) => {
    setToastText(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToastText(""), 3200);
  }, []);

  const act = useCallback(async (fn: () => Promise<void>, done?: string) => {
    await fn();
    await reload();
    if (done) toast(done);
  }, [reload, toast]);

  const value = useMemo(() => (portal ? { api, portal, reload, toast, act } : null), [api, portal, reload, toast, act]);

  if (error && !portal) return <GateMsg title="We couldn't open your account" text={error} />;
  if (!value) return <Splash text="Opening your marina…" />;

  const p = value.portal;
  const waiting = p.workOrders.filter((w) => w.approval?.state === "waiting").length;
  const docState = memberStatus(p.documents, p.marina, (p.slips.length > 0 || p.dryStack.boats.length > 0)).state;
  const docAlert = docState !== "ok" && docState !== "pending" ? 1 : 0;

  return (
    <Ctx.Provider value={value}>
      <div className="mb">
        {!isCloud && <div className="mb-demo">Sample member app. You're seeing it as {p.me.firstName} {p.me.lastName}. <Link to="/">Back to the staff app</Link></div>}
        <header className="mb-head">
          <div className="mb-head-in">
            <img src="/logo.png" alt="" />
            <span className="mb-marina">{p.marina.name}</span>
            <span className="spacer" />
            <nav className="mb-topnav">
              <NavLink to="/member" end>Home</NavLink>
              <NavLink to="/member/service">Service{waiting ? ` (${waiting})` : ""}</NavLink>
              <NavLink to="/member/documents">Documents</NavLink>
              <NavLink to="/member/profile">Profile</NavLink>
            </nav>
            <MeMenu initials={`${p.me.firstName[0] ?? ""}${p.me.lastName[0] ?? ""}`} />
          </div>
        </header>
        <main className="mb-main">
          <Routes>
            <Route index element={<MemberHome />} />
            <Route path="service" element={<MemberServicePage />} />
            <Route path="service/:id" element={<MemberWorkOrder />} />
            <Route path="documents" element={<MemberDocuments />} />
            <Route path="requests" element={<MemberRequests />} />
            <Route path="profile" element={<MemberProfile />} />
            <Route path="*" element={<Navigate to="/member" replace />} />
          </Routes>
        </main>
        <nav className="mb-tabs">
          <NavLink to="/member" end><Home />Home</NavLink>
          <NavLink to="/member/service"><Wrench />Service{waiting > 0 && <span className="dot">{waiting}</span>}</NavLink>
          <NavLink to="/member/documents"><FileText />Documents{docAlert > 0 && <span className="dot">!</span>}</NavLink>
          <NavLink to="/member/profile"><User />Profile</NavLink>
        </nav>
        {toastText && <div className="mb-toast" role="status"><Check />{toastText}</div>}
      </div>
    </Ctx.Provider>
  );
}

function MeMenu({ initials }: { initials: string }) {
  const nav = useNavigate();
  return (
    <button className="mb-me" aria-label="Your profile" onClick={() => nav("/member/profile")}>{initials.toUpperCase()}</button>
  );
}

export async function memberSignOut() {
  if (isCloud) await signOut();
  setDemoMember(null);
  localStorage.removeItem(MARINA_KEY);
}

function GateMsg({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  const nav = useNavigate();
  return (
    <div className="pub gate">
      <div className="gate-card">
        <img src="/logo.png" alt="" className="gate-logo" />
        <h1>{title}</h1>
        <p>{text}</p>
        {children}
        <button className="btn ghost" onClick={() => void memberSignOut().then(() => nav("/member/login"))}><LogOut />Sign out</button>
      </div>
    </div>
  );
}

function NotLinked({ email }: { email: string }) {
  return (
    <GateMsg title="We couldn't find your membership" text={`We looked for a slip holder with the email ${email} and didn't find one. Ask your marina office to check the email they have for you, or to send you an invitation.`}>
      <Link className="btn" to="/">I work at a marina</Link>
    </GateMsg>
  );
}
