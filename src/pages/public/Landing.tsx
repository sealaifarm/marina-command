import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Anchor, ArrowRight, BarChart3, CalendarCheck, Check, ClipboardCheck, LayoutDashboard, LogIn, Map as MapIcon,
  MessageSquareWarning, Settings, Smartphone, Users, Wrench,
} from "lucide-react";
import { useSession } from "../../lib/auth";
import "./public.css";

const FEATURES = [
  { icon: <MapIcon />, title: "Live marina map", text: "See every dock and slip in color. Tap a slip to see the boat, the customer and what is coming next." },
  { icon: <CalendarCheck />, title: "Reservations", text: "Book a slip in a few taps. Marina Command suggests the best fit for the boat and the dates." },
  { icon: <Anchor />, title: "Arrivals and departures", text: "Today's comings and goings in one list. Check boats in and out with a single button." },
  { icon: <ClipboardCheck />, title: "Dock walks", text: "Walk the docks with your phone and mark each slip as you go. Problems turn into tasks on the spot." },
  { icon: <Wrench />, title: "Tasks and customer reports", text: "Give work to your team, track what's done, and answer boaters' reports before they become complaints." },
  { icon: <Users />, title: "Customers, boats and leads", text: "Every boater, boat, contract and conversation in one place, including the people waiting for a slip." },
  { icon: <BarChart3 />, title: "Reports", text: "Occupancy, revenue and arrivals at a glance, ready to share with owners and managers." },
  { icon: <Smartphone />, title: "Works on any device", text: "Office computer, tablet in the dock house or phone on the pier. Nothing to install." },
];

const BENEFITS = [
  { n: "01", title: "Simple enough for everyone", text: "Big buttons, plain words and no training manual. If your team can use a phone, they can use Marina Command." },
  { n: "02", title: "Know your marina at a glance", text: "Who's in which slip, who's arriving today and what needs fixing, all on one screen." },
  { n: "03", title: "Fewer calls, fewer spreadsheets", text: "Stop chasing paper lists and whiteboards. Everyone works from the same up-to-date picture." },
];

const STEPS = [
  { title: "Add your docks", text: "Draw your docks and slips once. We'll help you bring in your current layout." },
  { title: "Bring in your boaters", text: "Import customers, boats and contracts from a spreadsheet, or add them as you go." },
  { title: "Run your day", text: "Open the map each morning. Arrivals, tasks and reports are waiting for you." },
];

const PLANS = [
  {
    name: "Harbor", monthly: 149, blurb: "For small marinas getting organized.", slips: "Up to 75 slips",
    items: ["Marina map and reservations", "Arrivals and departures", "Customers and boats", "3 staff accounts", "Email support"],
  },
  {
    name: "Marina", monthly: 299, blurb: "For busy marinas with a full team.", slips: "Up to 300 slips", popular: true,
    items: ["Everything in Harbor", "Dock walks and tasks", "Customer reports and leads", "Unlimited staff accounts", "Reports and exports", "Phone support"],
  },
  {
    name: "Fleet", monthly: null, blurb: "For groups running several marinas.", slips: "Unlimited slips",
    items: ["Everything in Marina", "Multiple marinas, one login", "Group-wide reports", "Personal setup and data import", "Dedicated account manager"],
  },
];

const FAQS = [
  { q: "How long does it take to get started?", a: "Most marinas are up and running in an afternoon. Add your docks and slips, bring in your customers, and you're ready to take reservations." },
  { q: "Do my staff need training?", a: "No. Marina Command is built for people who don't like computers. If they can send a text message, they can use it." },
  { q: "Can I bring in my existing customer list?", a: "Yes. Upload a spreadsheet of customers and boats and we'll match them up. On the Fleet plan we do the import for you." },
  { q: "Does it work on phones and tablets?", a: "Yes. It works in any modern web browser, so your dock team can use it on the pier and your office can use it at the desk." },
  { q: "What happens after the free trial?", a: "Pick the plan that fits your marina. If it's not for you, simply stop. We never ask for a card to start the trial." },
  { q: "Can I change plans later?", a: "Any time. Move up or down as your marina grows, and we'll adjust your bill straight away." },
];

export default function Landing() {
  const session = useSession();
  const [yearly, setYearly] = useState(true);

  return (
    <div className="pub">
      <header className="pub-head">
        <div className="pub-wrap pub-head-in">
          <Link to="/welcome" className="pub-brand"><img src="/logo.png" alt="" />Marina Command</Link>
          <nav className="pub-links">
            <a href="#features">Features</a>
            <a href="#how">How it works</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">Questions</a>
          </nav>
          <div className="pub-head-cta">
            {session ? (
              <Link to="/" className="btn primary">Open Marina Command <ArrowRight /></Link>
            ) : (
              <>
                <Link to="/login" className="btn ghost pub-login"><LogIn />Log in</Link>
                <Link to="/get-started" className="btn primary">Get started</Link>
              </>
            )}
          </div>
        </div>
      </header>

      <section className="pub-hero">
        <div className="pub-wrap pub-hero-in">
          <div className="pub-hero-copy">
            <span className="pub-eyebrow"><span className="dot" />Marina management, made simple</span>
            <h1>Run your whole marina from one calm screen.</h1>
            <p className="pub-lead">
              Slips, reservations, boaters and dock work in one place. Marina Command is so simple that
              everyone on your team will actually use it.
            </p>
            <div className="pub-cta-row">
              <Link to="/get-started" className="btn primary lg">Start free trial <ArrowRight /></Link>
              <Link to="/login" className="btn lg">Log in</Link>
            </div>
            <div className="pub-fine">
              <span><Check />Free for 30 days</span>
              <span><Check />No card needed</span>
              <span><Check />Set up in an afternoon</span>
            </div>
          </div>
          <ProductPreview />
        </div>
      </section>

      <section id="features" className="pub-section">
        <div className="pub-wrap">
          <div className="pub-sec-head">
            <span className="pub-kicker">Features</span>
            <h2>Everything your marina needs. Nothing it doesn't.</h2>
            <p>One tool for the office and the docks, built around the way marinas really work.</p>
          </div>
          <div className="pub-features">
            {FEATURES.map((f) => (
              <div key={f.title} className="pub-feature">
                <div className="pub-ficon">{f.icon}</div>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="pub-dark">
        <div className="pub-wrap">
          <div className="pub-sec-head light">
            <span className="pub-kicker">Why marinas choose us</span>
            <h2>Less time at the desk. More time on the water.</h2>
          </div>
          <div className="pub-benefits">
            {BENEFITS.map((b) => (
              <div key={b.n} className="pub-benefit">
                <span className="n">{b.n}</span>
                <h3>{b.title}</h3>
                <p>{b.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="how" className="pub-section">
        <div className="pub-wrap">
          <div className="pub-sec-head">
            <span className="pub-kicker">How it works</span>
            <h2>Up and running in three steps</h2>
          </div>
          <div className="pub-steps">
            {STEPS.map((s, i) => (
              <div key={s.title} className="pub-step">
                <span className="pub-step-n">{i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="pricing" className="pub-section pub-tint">
        <div className="pub-wrap">
          <div className="pub-sec-head">
            <span className="pub-kicker">Pricing</span>
            <h2>Simple plans that grow with your marina</h2>
            <p>Every plan starts with a free 30-day trial.</p>
            <div className="seg pub-seg">
              <button className={!yearly ? "on" : ""} onClick={() => setYearly(false)}>Monthly</button>
              <button className={yearly ? "on" : ""} onClick={() => setYearly(true)}>Yearly <span className="pub-save">2 months free</span></button>
            </div>
          </div>
          <div className="pub-plans">
            {PLANS.map((p) => (
              <div key={p.name} className={`pub-plan ${p.popular ? "popular" : ""}`}>
                {p.popular && <span className="pub-pop">Most popular</span>}
                <h3>{p.name}</h3>
                <p className="pub-plan-blurb">{p.blurb}</p>
                <div className="pub-price">
                  {p.monthly ? (
                    <>
                      <span className="amt">${yearly ? Math.round((p.monthly * 10) / 12) : p.monthly}</span>
                      <span className="per">/ month{yearly ? ", billed yearly" : ""}</span>
                    </>
                  ) : (
                    <span className="amt custom">Let's talk</span>
                  )}
                </div>
                <div className="pub-slips">{p.slips}</div>
                <Link to="/get-started" className={`btn block lg ${p.popular ? "mint" : p.monthly ? "primary" : ""}`}>
                  Start free trial
                </Link>
                <ul>
                  {p.items.map((it) => <li key={it}><Check />{it}</li>)}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="faq" className="pub-section">
        <div className="pub-wrap pub-faq-wrap">
          <div className="pub-sec-head left">
            <span className="pub-kicker">Questions</span>
            <h2>Good to know</h2>
            <p>Can't find your answer? We're happy to walk you through it.</p>
          </div>
          <div className="pub-faq">
            {FAQS.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="pub-wrap">
        <div className="pub-final">
          <div>
            <h2>Ready for a calmer marina?</h2>
            <p>Start your free trial today. It takes two minutes and no card.</p>
          </div>
          <div className="pub-cta-row">
            <Link to="/get-started" className="btn primary lg">Get started <ArrowRight /></Link>
            <Link to="/login" className="btn lg pub-btn-light">Log in</Link>
          </div>
        </div>
      </section>

      <footer className="pub-foot">
        <div className="pub-wrap pub-foot-in">
          <div className="pub-brand"><img src="/logo.png" alt="" />Marina Command</div>
          <nav>
            <a href="#features">Features</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">Questions</a>
            <Link to="/login">Log in</Link>
          </nav>
          <span className="muted small">© {new Date().getFullYear()} Marina Command</span>
        </div>
      </footer>
    </div>
  );
}

/* A small, static picture of the app: dark sidebar, today's numbers and a slip map. */
const SLIPS: Record<string, string> = { v: "var(--slip-vacant)", o: "var(--slip-occupied)", r: "var(--slip-reserved)", m: "var(--slip-maintenance)" };
const DOCKS = [
  { name: "A", top: "oooovoroooov", bottom: "oovoooomooro" },
  { name: "B", top: "rooovooooovo", bottom: "ooooorooovoo" },
];

function ProductPreview() {
  return (
    <div className="pub-preview" aria-hidden="true">
      <div className="pv-window">
        <div className="pv-side">
          <div className="pv-brand"><img src="/logo.png" alt="" /></div>
          <span><LayoutDashboard /></span>
          <span className="on"><Anchor /></span>
          <span><Users /></span>
          <span><CalendarCheck /></span>
          <span><BarChart3 /></span>
          <span><Settings /></span>
        </div>
        <div className="pv-main">
          <div className="pv-top">
            <div className="pv-search" />
            <div className="pv-btn">New Reservation</div>
          </div>
          <div className="pv-stats">
            <div className="pv-stat dark"><b>86%</b><small>Occupied</small></div>
            <div className="pv-stat"><b>7</b><small>Arriving today</small></div>
            <div className="pv-stat"><b>4</b><small>Leaving today</small></div>
          </div>
          <div className="pv-map">
            {DOCKS.map((d) => (
              <div key={d.name} className="pv-dock">
                <div className="pv-row">{d.top.split("").map((c, i) => <i key={i} style={{ background: SLIPS[c] }} />)}</div>
                <div className="pv-pier"><span>{d.name}</span></div>
                <div className="pv-row">{d.bottom.split("").map((c, i) => <i key={i} style={{ background: SLIPS[c] }} />)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="pv-float pv-float-a">
        <span className="pv-ic"><Anchor /></span>
        <div><b>Sea Breeze checked in</b><small>Slip A-07 · just now</small></div>
      </div>
      <div className="pv-float pv-float-b">
        <span className="pv-ic warn"><MessageSquareWarning /></span>
        <div><b>Water leak on B dock</b><small>Task sent to Mike</small></div>
      </div>
    </div>
  );
}
