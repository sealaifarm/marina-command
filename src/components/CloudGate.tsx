import { createContext, useCallback, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { claimMemberships, myMemberMarinas } from "../member/api";
import { ArrowRight, LogOut } from "lucide-react";
import { createMarina, loadMarinaState, myMarinas, type MembershipSummary } from "../data/cloud";
import { StoreProvider } from "../data/store";
import type { State } from "../data/types";
import { signOut, type Session } from "../lib/auth";
import "../pages/public/public.css";

const MARINA_KEY = "marina-command:marina";

interface MarinaCtx { marinas: MembershipSummary[]; currentId: string | null; switchTo: (id: string) => void }
const Ctx = createContext<MarinaCtx>({ marinas: [], currentId: null, switchTo: () => {} });
export const useMarinas = () => useContext(Ctx);

export function Splash({ text = "Loading your marina…" }: { text?: string }) {
  return (
    <div className="splash">
      <img src="/logo.png" alt="" />
      <p>{text}</p>
    </div>
  );
}

/** Signed in with Supabase: pick the marina, load its data, then show the app. */
export function CloudGate({ session, children }: { session: Session; children: ReactNode }) {
  const [marinas, setMarinas] = useState<MembershipSummary[] | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState("");
  const [isMemberOnly, setMemberOnly] = useState(false);

  const refresh = useCallback(async () => {
    try {
      let list = await myMarinas(session.userId!);
      // Slip holders with their own login go to the member app
      if (!list.length) {
        let mine = await myMemberMarinas().catch(() => []);
        if (!mine.length && session.account === "member") {
          await claimMemberships().catch(() => 0);
          mine = await myMemberMarinas().catch(() => []);
        }
        if (mine.length || session.account === "member") { setMemberOnly(true); return; }
      }
      // First sign-in after creating an account: create the marina named at sign-up
      if (!list.length && session.marina && !localStorage.getItem(`marina-command:created:${session.userId}`)) {
        try {
          await createMarina(session.marina);
          localStorage.setItem(`marina-command:created:${session.userId}`, "1");
          list = await myMarinas(session.userId!);
        } catch {
          // fall through to the "Set up your marina" screen, with the name filled in
        }
      }
      setMarinas(list);
      const active = list.filter((m) => m.active);
      const saved = localStorage.getItem(MARINA_KEY);
      setCurrentId(active.find((m) => m.marinaId === saved)?.marinaId ?? active[0]?.marinaId ?? null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [session.userId, session.marina, session.account]);

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    if (!currentId) return;
    setState(null);
    localStorage.setItem(MARINA_KEY, currentId);
    loadMarinaState(currentId, session.userId!).then(setState).catch((e) => setError((e as Error).message));
  }, [currentId, session.userId]);

  if (isMemberOnly) return <Navigate to="/member" replace />;
  if (error) return <GateMessage title="We couldn't open your marina" text={`${error} Please refresh the page to try again.`} />;
  if (!marinas) return <Splash />;
  if (!currentId) {
    const off = marinas.find((m) => !m.active);
    if (off) return <GateMessage title="Your access is turned off" text={`A manager at ${off.marinaName} has turned off your access. Ask them to turn it back on.`} />;
    return <NoMarina initialName={session.marina ?? ""} onCreated={(id) => { localStorage.setItem(MARINA_KEY, id); localStorage.setItem(`marina-command:created:${session.userId}`, "1"); void refresh(); }} />;
  }
  if (!state || state.currentUserId !== session.userId) return <Splash />;

  return (
    <Ctx.Provider value={{ marinas, currentId, switchTo: (id) => setCurrentId(id) }}>
      <StoreProvider key={currentId} initial={state} marinaId={currentId}>{children}</StoreProvider>
    </Ctx.Provider>
  );
}

function GateMessage({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div className="pub gate">
      <div className="gate-card">
        <img src="/logo.png" alt="" className="gate-logo" />
        <h1>{title}</h1>
        <p>{text}</p>
        {children}
        <button className="btn ghost" onClick={() => void signOut()}><LogOut />Sign out</button>
      </div>
    </div>
  );
}

function NoMarina({ initialName, onCreated }: { initialName: string; onCreated: (id: string) => void }) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Please enter your marina's name.");
    setBusy(true);
    try {
      onCreated(await createMarina(name.trim()));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  return (
    <GateMessage title="Set up your marina" text="Name your marina to get started. If your manager invited you, open the link in your invitation email instead.">
      <form className="gate-form" onSubmit={submit} noValidate>
        {error && <div className="alert red auth-alert">{error}</div>}
        <div className={error ? "field error" : "field"}>
          <label htmlFor="marina">Marina name</label>
          <input id="marina" value={name} onChange={(e) => { setName(e.target.value); setError(""); }} placeholder="e.g. Harbor Point Marina" autoFocus />
        </div>
        <button className="btn primary lg block" disabled={busy}>{busy ? "One moment…" : "Create marina"} {!busy && <ArrowRight />}</button>
      </form>
    </GateMessage>
  );
}
