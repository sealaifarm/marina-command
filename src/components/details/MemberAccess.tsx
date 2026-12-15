import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Copy, ExternalLink, Send, Smartphone } from "lucide-react";
import { useStore } from "../../data/store";
import type { Customer } from "../../data/types";
import { isCloud } from "../../lib/supabase";
import { inviteMember, memberInviteStatus, removeMemberLogin, type MemberInviteStatus } from "../../data/cloud";
import { useMarinas } from "../CloudGate";
import { setDemoMember } from "../../member/api";
import { timeAgoLc } from "../../lib/date";
import { Confirm, Modal } from "../ui";

/**
 * The member's own login: invite them, see whether they've set it up, and (in the sample) open their app.
 */
export function MemberAccess({ c }: { c: Customer }) {
  const { state, toast } = useStore();
  const { currentId } = useMarinas();
  const nav = useNavigate();
  const [status, setStatus] = useState<MemberInviteStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [linkBox, setLinkBox] = useState<{ link: string; email: string; why?: string } | null>(null);
  const [demoInvite, setDemoInvite] = useState(false);
  const [removing, setRemoving] = useState(false);

  const local = (state.memberLogins ?? []).includes(c.id);
  useEffect(() => {
    if (!isCloud || !currentId) return;
    memberInviteStatus(currentId, c.id).then(setStatus).catch(() => setStatus(null));
  }, [currentId, c.id]);
  const hasLogin = isCloud ? status?.hasLogin ?? local : local;

  if (c.kind !== "tenant") return null;

  const invite = async () => {
    if (!c.email) return toast(`Add an email for ${c.firstName} first (Edit).`);
    if (!isCloud) return setDemoInvite(true);
    setBusy(true);
    try {
      const r = await inviteMember(currentId!, c.id);
      if (r.emailed) toast(`Invitation sent to ${r.email}`);
      else setLinkBox({ link: r.link, email: r.email, why: r.emailError });
      setStatus(await memberInviteStatus(currentId!, c.id));
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const openAsMember = () => {
    setDemoMember(c.id);
    nav("/member");
  };

  return (
    <div className="d-section">
      <h3>Member app</h3>
      <div className="member-access">
        <span className={`ma-ic ${hasLogin ? "on" : ""}`}><Smartphone /></span>
        <div className="grow small">
          {hasLogin ? "Using the app"
            : status?.invitedAt ? `Invited ${timeAgoLc(status.invitedAt)}${status.expiresAt && new Date(status.expiresAt) < new Date() ? ", link expired" : ""}`
            : "Not invited yet"}
        </div>
        {!hasLogin && <button className="btn sm" disabled={busy} onClick={() => void invite()}><Send />{busy ? "Sending…" : status?.invitedAt ? "Send again" : "Invite"}</button>}
        {!isCloud && <button className="btn sm ghost" onClick={openAsMember} title={`See ${c.firstName}'s app`}><ExternalLink />See app</button>}
        {hasLogin && isCloud && <button className="btn sm ghost danger" onClick={() => setRemoving(true)}>Turn off</button>}
      </div>

      {linkBox && (
        <Modal title="Send this link yourself" onClose={() => setLinkBox(null)} size="narrow">
          <p className="muted" style={{ marginTop: 0, lineHeight: 1.6 }}>The email to {linkBox.email} didn't go out{linkBox.why ? ` (${linkBox.why})` : ""}. You can text or email this link to {c.firstName} instead. It works for 30 days.</p>
          <div className="copy-link">
            <input readOnly value={linkBox.link} onFocus={(e) => e.target.select()} />
            <button className="btn sm" onClick={() => { void navigator.clipboard.writeText(linkBox.link); toast("Link copied"); }}><Copy />Copy</button>
          </div>
          <div style={{ height: 18 }} />
        </Modal>
      )}
      {demoInvite && (
        <Confirm
          title={`Invite ${c.firstName}?`}
          confirmLabel={`Open ${c.firstName}'s app`}
          onClose={() => setDemoInvite(false)}
          onConfirm={openAsMember}
          text={<>In the live app, {c.firstName} gets an email at <b>{c.email}</b> with a link to choose a password. This is the sample marina, so you can open the member app as {c.firstName} right away.</>}
        />
      )}
      {removing && (
        <Confirm
          title="Turn off this login?"
          danger
          confirmLabel="Turn off"
          onClose={() => setRemoving(false)}
          onConfirm={() => {
            removeMemberLogin(currentId!, c.id)
              .then(() => memberInviteStatus(currentId!, c.id).then(setStatus))
              .then(() => toast(`${c.firstName} can no longer log in to the member app`))
              .catch((e) => toast((e as Error).message));
          }}
          text={`${c.firstName} won't be able to log in to the member app anymore. Their records stay. You can invite them again later.`}
        />
      )}
    </div>
  );
}
