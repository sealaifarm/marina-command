import { useSyncExternalStore } from "react";
import { isCloud, supabase } from "./supabase";

/*
 * Sign-in for both modes:
 *  - Cloud (Supabase configured): real accounts through Supabase Auth.
 *  - Demo (no Supabase env vars): a local session so the app can be tried offline.
 */

const KEY = "marina-command:session";

export interface Session { email: string; userId?: string; name?: string; marina?: string; /** "member" for slip holders who signed up in the member app */ account?: string; at: string }

const listeners = new Set<() => void>();
/** undefined = still checking, null = signed out */
let current: Session | null | undefined = isCloud ? undefined : readLocal();

function readLocal(): Session | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "null");
  } catch {
    return null;
  }
}

function set(s: Session | null) {
  current = s;
  listeners.forEach((l) => l());
}

if (supabase) {
  const fromSupabase = (s: { user: { id: string; email?: string; user_metadata?: Record<string, unknown> } } | null): Session | null =>
    s ? { email: s.user.email ?? "", userId: s.user.id, name: (s.user.user_metadata?.full_name as string) || undefined, marina: (s.user.user_metadata?.marina_name as string) || undefined, account: (s.user.user_metadata?.account as string) || undefined, at: new Date().toISOString() } : null;
  supabase.auth.getSession().then(({ data }) => set(fromSupabase(data.session)));
  supabase.auth.onAuthStateChange((_e, s) => {
    const next = fromSupabase(s);
    // avoid re-rendering the whole app on token refresh
    if (current && next && current.userId === next.userId) return;
    set(next);
  });
}

export function useSession(): Session | null | undefined {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => current,
  );
}

export async function signIn(email: string, password: string): Promise<string | null> {
  if (!supabase) {
    const s = { email, at: new Date().toISOString() };
    localStorage.setItem(KEY, JSON.stringify(s));
    set(s);
    return null;
  }
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (!error) return null;
  if (/confirm/i.test(error.message)) return "Please confirm your email first. Check your inbox for the link.";
  return "That email and password don't match.";
}

/** Create an account and the marina it manages. */
export async function signUp(p: { marina: string; name: string; email: string; password: string }): Promise<{ error?: string; needsConfirm?: boolean }> {
  if (!supabase) {
    const s = { email: p.email, name: p.name, marina: p.marina, at: new Date().toISOString() };
    localStorage.setItem(KEY, JSON.stringify(s));
    set(s);
    return {};
  }
  const { data, error } = await supabase.auth.signUp({
    email: p.email,
    password: p.password,
    options: { data: { full_name: p.name, marina_name: p.marina }, emailRedirectTo: `${window.location.origin}/` },
  });
  if (error) return { error: /registered|exists/i.test(error.message) ? "There's already an account with this email. Please log in." : error.message };
  if (!data.session) return { needsConfirm: true };
  return {};
}

export async function signOut() {
  if (supabase) await supabase.auth.signOut();
  else localStorage.removeItem(KEY);
  localStorage.removeItem("marina-command:marina");
  set(null);
}

export async function requestPasswordReset(email: string): Promise<string | null> {
  if (!supabase) return null;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
  return error ? error.message : null;
}

export async function updatePassword(password: string): Promise<string | null> {
  if (!supabase) return null;
  const { error } = await supabase.auth.updateUser({ password });
  return error ? error.message : null;
}
