import { ArrowLeft, Map, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useStore } from "../data/store";
import type { EntityRef } from "../data/types";
import { useEscape } from "./ui";
import { EDIT_PAGES } from "../lib/access";
import { useCan } from "./details/common";
import { SlipActions, SlipBody, SlipHeader } from "./details/SlipDetails";
import * as R from "./details/Records";
import * as F from "./details/FloatPlanDetails";
import * as D from "./details/DocumentDetails";

const COLL: Record<EntityRef["type"], "slips" | "customers" | "boats" | "reservations" | "tasks" | "reports" | "leads" | "contacts" | "floatPlans" | "documents"> = {
  floatplan: "floatPlans", document: "documents",
  slip: "slips", customer: "customers", boat: "boats", reservation: "reservations", task: "tasks", report: "reports", lead: "leads", contact: "contacts",
};

export function EntityDrawer() {
  const { state, drawer, back, closeDrawer } = useStore();
  const nav = useNavigate();
  const can = useCan();
  const ref = drawer[drawer.length - 1];
  useEscape(() => { if (!document.querySelector(".modal")) closeDrawer(); }, !!ref);
  if (!ref) return null;
  const exists = (state[COLL[ref.type]] as { id: string }[]).some((x) => x.id === ref.id);
  if (!exists) return null;

  let head: JSX.Element, body: JSX.Element, actions: JSX.Element;
  switch (ref.type) {
    case "slip": head = <SlipHeader slipId={ref.id} />; body = <SlipBody slipId={ref.id} inDrawer />; actions = <SlipActions slipId={ref.id} />; break;
    case "customer": head = <R.CustomerHeader id={ref.id} />; body = <R.CustomerBody id={ref.id} />; actions = <R.CustomerActions id={ref.id} />; break;
    case "boat": head = <R.BoatHeader id={ref.id} />; body = <R.BoatBody id={ref.id} />; actions = <R.BoatActions id={ref.id} />; break;
    case "reservation": head = <R.ReservationHeader id={ref.id} />; body = <R.ReservationBody id={ref.id} />; actions = <R.ReservationActions id={ref.id} />; break;
    case "task": head = <R.TaskHeader id={ref.id} />; body = <R.TaskBody id={ref.id} />; actions = <R.TaskActions id={ref.id} />; break;
    case "report": head = <R.ReportHeader id={ref.id} />; body = <R.ReportBody id={ref.id} />; actions = <R.ReportActions id={ref.id} />; break;
    case "lead": head = <R.LeadHeader id={ref.id} />; body = <R.LeadBody id={ref.id} />; actions = <R.LeadActions id={ref.id} />; break;
    case "floatplan": head = <F.FloatPlanHeader id={ref.id} />; body = <F.FloatPlanBody id={ref.id} />; actions = <F.FloatPlanActions id={ref.id} />; break;
    case "document": head = <D.DocumentHeader id={ref.id} />; body = <D.DocumentBody id={ref.id} />; actions = <D.DocumentActions id={ref.id} />; break;
    case "contact": head = <R.ContactHeader id={ref.id} />; body = <R.ContactBody id={ref.id} />; actions = <R.ContactActions id={ref.id} />; break;
  }

  return (
    <>
      <div className="overlay" onClick={closeDrawer} />
      <aside className="drawer" key={`${ref.type}${ref.id}${drawer.length}`} role="dialog" aria-modal="true">
        <div className="drawer-head">
          {drawer.length > 1 && <button className="icon-btn plain" onClick={back} aria-label="Back"><ArrowLeft /></button>}
          <div className="titles">{head}</div>
          {ref.type === "slip" && (
            <button className="icon-btn plain" title="Show on map" aria-label="Show on map" onClick={() => { closeDrawer(); nav(`/marina/map?slip=${ref.id}`); }}><Map /></button>
          )}
          <button className="icon-btn plain" onClick={closeDrawer} aria-label="Close"><X /></button>
        </div>
        <div className="drawer-body">{body}</div>
        {(!EDIT_PAGES[ref.type] || can(EDIT_PAGES[ref.type])) && <div className="drawer-actions">{actions}</div>}
      </aside>
    </>
  );
}
