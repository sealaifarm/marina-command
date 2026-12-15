import { useMemo, useState } from "react";
import { Mail, Phone, Plus, QrCode as QrCodeIcon, Sailboat, Search, UserRound, Users } from "lucide-react";
import { CopyLink } from "../components/details/common";
import { useStore, uid } from "../data/store";
import type { Boat, Contact, Customer, Lead, LeadStatus } from "../data/types";
import { byId, fullName } from "../data/selectors";
import { relDay, today } from "../lib/date";
import { Avatar, Empty, LeadPill, PageHead, Pill, SlipChip } from "../components/ui";
import { EditModal } from "../components/EditModal";
import { AddBoat, contactFields, customerFields, leadFields, newToken } from "../components/details/Records";
import { customerPageUrl, QrPanel } from "../components/QrCode";

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="search-wrap" style={{ maxWidth: 280 }}>
      <Search />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  );
}

/* ================= CUSTOMERS ================= */
export function CustomersPage() {
  const { state, open, add, log } = useStore();
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const members = useMemo(() => state.customers.filter((c) => c.kind === "tenant"), [state.customers]);
  const rows = useMemo(() => {
    const s = q.toLowerCase().trim();
    return members
      .filter((c) => {
        if (!s) return true;
        const boats = state.boats.filter((b) => b.ownerId === c.id).map((b) => `${b.name} ${b.slipId ?? ""}`).join(" ");
        return `${fullName(c)} ${c.phone} ${c.email} ${c.city} ${boats}`.toLowerCase().includes(s);
      })
      .sort((a, b) => a.lastName.localeCompare(b.lastName));
  }, [members, state.boats, q]);

  return (
    <>
      <PageHead title="Members" sub={`${members.length} members`} actions={<button className="btn primary" onClick={() => setAdding(true)}><Plus />Add member</button>} />
      <div className="filters">
        <SearchBox value={q} onChange={setQ} placeholder="Name, phone, boat or slip" />
      </div>
      <div className="table-wrap">
        <div className="table-scroll">
          <table style={{ minWidth: 680 }}>
            <thead><tr><th>Member</th><th className="hide-sm">Contact</th><th className="hide-sm">Boats</th><th>Slip</th></tr></thead>
            <tbody>
              {rows.map((c) => {
                const boats = state.boats.filter((b) => b.ownerId === c.id);
                const slips = boats.map((b) => b.slipId).filter(Boolean) as string[];
                return (
                  <tr key={c.id} onClick={() => open({ type: "customer", id: c.id })}>
                    <td><div className="cell-person"><Avatar name={fullName(c)} /><div><div className="cell-main">{fullName(c)}</div><div className="cell-sub">{c.city}</div></div></div></td>
                    <td className="hide-sm"><div>{c.phone}</div><div className="cell-sub">{c.email}</div></td>
                    <td className="hide-sm">{boats.length ? boats.map((b) => <span key={b.id} className="tag">{b.name}</span>) : <span className="faint">—</span>}</td>
                    <td>{slips.length ? slips.map((sl) => <span key={sl} style={{ marginRight: 4 }}><SlipChip slipId={sl} /></span>) : boats.some((b) => b.dryStack) ? boats.filter((b) => b.dryStack).map((b) => <span key={b.id} className="ds-spot" style={{ marginRight: 4 }}>{b.rackSpot || "Rack"}</span>) : <span className="faint">—</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <Empty icon={<Users />} text={members.length ? "No members match." : "No members yet."} />}
      </div>
      {adding && (
        <EditModal
          title="Add member"
          fields={customerFields}
          initial={{ firstName: "", lastName: "", phone: "", email: "", city: "" }}
          saveLabel="Add member"
          onClose={() => setAdding(false)}
          onSave={(v) => {
            const c = { id: uid("c"), ...(v as object), kind: "tenant", since: new Date().toISOString().slice(0, 10), notes: "" } as Customer;
            add("customers", c);
            log(`Added member ${c.firstName} ${c.lastName}`, { customerId: c.id });
            open({ type: "customer", id: c.id });
          }}
        />
      )}
    </>
  );
}

/* ================= BOATS ================= */
export function BoatsPage() {
  const { state, open, add, log } = useStore();
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState<"all" | "home" | "visiting" | "away">("all");
  const [q, setQ] = useState("");
  const visiting = new Map(state.reservations.filter((r) => r.status === "Checked in" && r.boatId).map((r) => [r.boatId, r.slipId]));
  const cat = (b: Boat) => (b.slipId || b.dryStack ? "home" : visiting.has(b.id) ? "visiting" : "away");
  const memberIds = new Set(state.customers.filter((c) => c.kind === "tenant").map((c) => c.id));
  const memberBoats = state.boats.filter((b) => memberIds.has(b.ownerId));
  const rows = memberBoats
    .filter((b) => f === "all" || cat(b) === f)
    .filter((b) => {
      const s = q.toLowerCase().trim();
      if (!s) return true;
      return `${b.name} ${b.make} ${b.registration} ${fullName(byId(state.customers, b.ownerId))} ${b.slipId ?? ""}`.toLowerCase().includes(s);
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const labels = [["all", "All"], ["home", "In their slip"], ["away", "No slip"]] as const;

  return (
    <>
      <PageHead title="Boats" actions={<button className="btn primary" onClick={() => setAdding(true)} disabled={!memberIds.size}><Plus />Add boat</button>} />
      <div className="filters">
        {labels.map(([k, l]) => <button key={k} className={`pill ${f === k ? "active" : ""}`} onClick={() => setF(k)}>{l} <span className="count">{k === "all" ? memberBoats.length : memberBoats.filter((b) => cat(b) === k).length}</span></button>)}
        <span className="spacer" />
        <SearchBox value={q} onChange={setQ} placeholder="Boat, owner, registration" />
      </div>
      <div className="table-wrap">
        <div className="table-scroll">
          <table style={{ minWidth: 760 }}>
            <thead><tr><th>Boat</th><th className="hide-sm">Size</th><th className="hide-sm">Owner</th><th>Slip</th><th className="hide-sm">Power</th></tr></thead>
            <tbody>
              {rows.map((b) => {
                const owner = byId(state.customers, b.ownerId);
                const slip = b.slipId ?? visiting.get(b.id) ?? null;
                return (
                  <tr key={b.id} onClick={() => open({ type: "boat", id: b.id })}>
                    <td><div className="cell-main">{b.name}</div><div className="cell-sub">{b.make}{b.year ? `, ${b.year}` : ""}</div></td>
                    <td className="hide-sm"><div className="cell-main">{b.length} ft</div><div className="cell-sub">{b.beam} ft beam · {b.draft} ft draft</div></td>
                    <td className="hide-sm">{owner ? <span className="link" style={{ color: "var(--ink)" }} onClick={(e) => { e.stopPropagation(); open({ type: "customer", id: owner.id }); }}>{fullName(owner)}</span> : "—"}</td>
                    <td>{slip ? <SlipChip slipId={slip} /> : b.dryStack ? <span className="ds-spot">{b.rackSpot || "Rack"}</span> : <span className="faint">—</span>}</td>
                    <td className="hide-sm">{b.power}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <Empty icon={<Sailboat />} text="No boats match." />}
      </div>
      {adding && <AddBoat onClose={() => setAdding(false)} onAdd={(b) => { add("boats", b); log(`Added boat ${b.name}`, { boatId: b.id, customerId: b.ownerId }); open({ type: "boat", id: b.id }); }} />}
    </>
  );
}

/* ================= MEMBER PAGE (QR) ================= */
export function MemberPage() {
  const { state, update } = useStore();
  const [tab, setTab] = useState<"marina" | "member">("marina");
  const [q, setQ] = useState("");
  const [pickedId, setPickedId] = useState<string | null>(null);
  const members = state.customers.filter((c) => c.kind === "tenant");
  const picked = members.find((c) => c.id === pickedId);
  const s = q.toLowerCase().trim();
  const matches = s
    ? members
        .filter((c) => {
          const boats = state.boats.filter((b) => b.ownerId === c.id).map((b) => `${b.name} ${b.slipId ?? ""}`).join(" ");
          return `${fullName(c)} ${c.phone} ${c.email} ${boats}`.toLowerCase().includes(s);
        })
        .sort((a, b) => a.lastName.localeCompare(b.lastName))
        .slice(0, 8)
    : [];
  const pick = (c: Customer) => {
    if (!c.portalToken) update("customers", c.id, { portalToken: newToken() });
    setPickedId(c.id);
    setQ("");
  };
  const token = picked?.portalToken;
  return (
    <>
      <PageHead title="Member Page" />
      {state.publicCode ? (
        <>
          <div className="filters">
            <div className="seg">
              <button className={tab === "marina" ? "on" : ""} onClick={() => setTab("marina")}>Marina</button>
              <button className={tab === "member" ? "on" : ""} onClick={() => setTab("member")}>One member</button>
            </div>
          </div>
          {tab === "marina" ? (
            <div className="card card-pad">
              <QrPanel url={customerPageUrl(state.publicCode)} title={state.settings.name} subtitle="Need help or going out?" fileName={`${state.settings.name} QR code`} />
            </div>
          ) : (
            <div className="card card-pad member-qr">
              <div className="search-wrap" style={{ maxWidth: 420 }}>
                <Search />
                <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Member name, boat or slip" />
              </div>
              {s && (
                <div className="member-qr-results">
                  {matches.map((c) => {
                    const boats = state.boats.filter((b) => b.ownerId === c.id);
                    return (
                      <button key={c.id} type="button" className="member-qr-row" onClick={() => pick(c)}>
                        <Avatar name={fullName(c)} size="sm" />
                        <span className="grow"><b>{fullName(c)}</b><span className="small muted">{boats.map((b) => `${b.name}${b.slipId ? ` · ${b.slipId}` : ""}`).join(", ") || c.phone}</span></span>
                      </button>
                    );
                  })}
                  {matches.length === 0 && <div className="small muted" style={{ padding: "10px 4px" }}>No members match.</div>}
                </div>
              )}
              {!s && picked && token && (
                <div style={{ marginTop: 20 }}>
                  <div className="cell-person" style={{ marginBottom: 14 }}>
                    <Avatar name={fullName(picked)} />
                    <div><div className="cell-main">{fullName(picked)}</div><div className="cell-sub">{state.boats.filter((b) => b.ownerId === picked.id).map((b) => `${b.name}${b.slipId ? ` · ${b.slipId}` : ""}`).join(", ")}</div></div>
                  </div>
                  <QrPanel url={customerPageUrl(state.publicCode, token)} title={fullName(picked)} subtitle={state.settings.name} fileName={`${fullName(picked)} QR code`} />
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="card"><Empty icon={<QrCodeIcon />} text="The member page needs one more database update. Run supabase/migrations/0002_customer_page.sql in Supabase, then refresh." /></div>
      )}
    </>
  );
}

/* ================= LEADS ================= */
export function LeadsPage() {
  const { state, open, add } = useStore();
  const [f, setF] = useState<LeadStatus | "all">("all");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const t = today();
  const isOpen = (l: Lead) => l.status !== "Won" && l.status !== "Lost";
  const overdue = state.leads.filter((l) => isOpen(l) && l.followUp && l.followUp < t).length;
  const dueSoon = state.leads.filter((l) => isOpen(l) && l.followUp && l.followUp >= t && l.followUp <= t).length;
  const rows = state.leads
    .filter((l) => f === "all" || l.status === f)
    .filter((l) => !q.trim() || `${l.name} ${l.boat} ${l.email} ${l.phone}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.followUp ?? "9999").localeCompare(b.followUp ?? "9999"));
  const colors: Record<LeadStatus, string> = { New: "var(--status-new)", Contacted: "var(--status-contacted)", Qualified: "var(--status-qualified)", Won: "var(--status-won)", Lost: "var(--status-lost)" };

  return (
    <>
      <PageHead title="Leads" actions={<button className="btn primary" onClick={() => setAdding(true)}><Plus />Add lead</button>} />
      <div className="stat-strip">
        <button className="stat dark" onClick={() => setF("all")}><div className="num">{state.leads.filter(isOpen).length}</div><div className="lbl">Open leads</div></button>
        <div className="stat red" style={{ cursor: "default" }}><div className="num">{overdue}</div><div className="lbl">Overdue follow-ups</div></div>
        <div className="stat amber" style={{ cursor: "default" }}><div className="num">{dueSoon}</div><div className="lbl">Follow up today</div></div>
        <button className="stat" onClick={() => setF("Qualified")}><div className="num">{state.leads.filter((l) => l.status === "Qualified").length}</div><div className="lbl">Qualified</div></button>
        <button className="stat green" onClick={() => setF("Won")}><div className="num">{state.leads.filter((l) => l.status === "Won").length}</div><div className="lbl">Won</div></button>
      </div>
      <div className="filters">
        <button className={`pill ${f === "all" ? "active" : ""}`} onClick={() => setF("all")}>All <span className="count">{state.leads.length}</span></button>
        {(["New", "Contacted", "Qualified", "Won", "Lost"] as LeadStatus[]).map((s) => (
          <button key={s} className={`pill ${f === s ? "active" : ""}`} onClick={() => setF(s)}><span className="pill-dot" style={{ background: colors[s] }} />{s} <span className="count">{state.leads.filter((l) => l.status === s).length}</span></button>
        ))}
        <span className="spacer" />
        <SearchBox value={q} onChange={setQ} placeholder="Search leads or boats" />
      </div>
      <div className="table-wrap">
        <div className="table-scroll">
          <table style={{ minWidth: 820 }}>
            <thead><tr><th>Lead</th><th>Status</th><th className="hide-sm">Vessel</th><th className="hide-sm">Interest</th><th>Follow-up</th><th className="hide-sm">Owner</th></tr></thead>
            <tbody>
              {rows.map((l) => {
                const owner = byId(state.staff, l.ownerId);
                const od = isOpen(l) && l.followUp && l.followUp < t;
                const td = isOpen(l) && l.followUp === t;
                return (
                  <tr key={l.id} onClick={() => open({ type: "lead", id: l.id })}>
                    <td><div className="cell-main">{l.name}</div><div className="cell-sub nowrap">{l.phone}</div></td>
                    <td><LeadPill s={l.status} /></td>
                    <td className="hide-sm"><div className="cell-main">{l.boat || "—"}</div><div className="cell-sub">{l.boatLength ? `${l.boatLength} ft` : ""}</div></td>
                    <td className="hide-sm"><span className="tag">{l.interest}</span></td>
                    <td>{l.followUp && isOpen(l) ? <Pill cls={od ? "sp-red" : td ? "sp-amber" : "sp-gray"}>{relDay(l.followUp)}</Pill> : <span className="faint">—</span>}</td>
                    <td className="hide-sm">{owner ? <div className="cell-person"><Avatar name={owner.name} size="sm" />{owner.name.split(" ")[0]}</div> : <span className="faint" style={{ fontStyle: "italic" }}>Unassigned</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <Empty icon={<Search />} text="No leads match these filters." />}
      </div>
      {adding && (
        <EditModal
          title="Add lead"
          fields={leadFields}
          initial={{ name: "", phone: "", email: "", boat: "", boatLength: "", interest: "Annual slip", followUp: t, notes: "" }}
          saveLabel="Add lead"
          onClose={() => setAdding(false)}
          onSave={(v) => {
            const l = { id: uid("l"), ...(v as object), boatLength: Number(v.boatLength) || 0, status: "New", ownerId: state.currentUserId, createdAt: new Date().toISOString() } as Lead;
            add("leads", l);
          }}
        />
      )}
    </>
  );
}

/* ================= CONTACTS ================= */
export function ContactsPage() {
  const { state, open, add } = useStore();
  const [f, setF] = useState<Contact["category"] | "all">("all");
  const [adding, setAdding] = useState(false);
  const cats: Contact["category"][] = ["Emergency", "Authority", "Service", "Vendor"];
  const rows = state.contacts.filter((c) => f === "all" || c.category === f).sort((a, b) => cats.indexOf(a.category) - cats.indexOf(b.category) || a.name.localeCompare(b.name));
  return (
    <>
      <PageHead title="Contacts" actions={<button className="btn primary" onClick={() => setAdding(true)}><Plus />Add contact</button>} />
      <div className="filters">
        <button className={`pill ${f === "all" ? "active" : ""}`} onClick={() => setF("all")}>All <span className="count">{state.contacts.length}</span></button>
        {cats.map((c) => <button key={c} className={`pill ${f === c ? "active" : ""}`} onClick={() => setF(c)}>{c} <span className="count">{state.contacts.filter((x) => x.category === c).length}</span></button>)}
      </div>
      <div className="contact-grid">
        {rows.map((k) => (
          <div key={k.id} className="card contact-card" onClick={() => open({ type: "contact", id: k.id })}>
            <div className="row" style={{ alignItems: "flex-start" }}>
              <span className={`cc-icon ${k.category === "Emergency" ? "red" : ""}`}><UserRound size={18} /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="strong">{k.name}</div>
                <div className="small muted">{k.role}{k.company && k.company !== k.name ? ` · ${k.company}` : ""}</div>
              </div>
              <Pill cls={k.category === "Emergency" ? "sp-red" : k.category === "Authority" ? "sp-purple" : k.category === "Service" ? "sp-blue" : "sp-gray"} plain>{k.category}</Pill>
            </div>
            <div className="contact-row" onClick={(e) => e.stopPropagation()}>
              {k.phone && <CopyLink href={`tel:${k.phone.replace(/[^\d+]/g, "")}`} copy={k.phone} what="Number" icon={<Phone />} label={k.phone} />}
              {k.email && <CopyLink href={`mailto:${k.email}`} copy={k.email} what="Email" icon={<Mail />} label="Email" />}
            </div>
          </div>
        ))}
      </div>
      {adding && (
        <EditModal title="Add contact" fields={contactFields} initial={{ name: "", company: "", role: "", category: "Service", phone: "", email: "", notes: "" }} saveLabel="Add contact" onClose={() => setAdding(false)}
          onSave={(v) => add("contacts", { id: uid("k"), ...(v as object) } as Contact)} />
      )}
    </>
  );
}
