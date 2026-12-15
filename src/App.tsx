import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { StoreProvider } from "./data/store";
import { Layout } from "./components/Layout";
import Dashboard from "./pages/Dashboard";
import MarinaMap from "./pages/MarinaMap";
import { DockWalkRun, DockWalksPage } from "./pages/DockWalks";
import { TasksPage } from "./pages/MarinaWork";
import ReviewPage from "./pages/Review";
import { BoatsPage, ContactsPage, CustomersPage, LeadsPage, MemberPage } from "./pages/People";
import DocksSlipsPage from "./pages/DocksSlips";
import { ReservationsPage } from "./pages/Reservations";
import ReportsPage from "./pages/Reports";
import { DocumentsPage } from "./pages/Documents";
import { HoursPage, WorkOrderPage, WorkOrdersPage } from "./pages/Service";
import { LaunchesPage, LaunchLogPage, RackPage } from "./pages/DryStack";
import FloatPlansPage from "./pages/FloatPlans";
import LayoutEditor from "./pages/LayoutEditor";
import Landing from "./pages/public/Landing";
import CustomerPage from "./pages/public/CustomerPage";
import Login, { ForgotPassword, Join, ResetPassword } from "./pages/public/Login";
import { CloudGate, Splash } from "./components/CloudGate";
import { isCloud } from "./lib/supabase";
import { useSession } from "./lib/auth";
import { SettingsMarina, SettingsPreferences, SettingsRates, SettingsUsers } from "./pages/Settings";
import MemberApp from "./member/MemberApp";
import { MemberLogin, MemberSignup } from "./member/MemberAuth";

export default function App() {
  return (
    <BrowserRouter>
        <Routes>
          <Route path="welcome" element={<Landing />} />
          <Route path="login" element={<Login />} />
          <Route path="get-started" element={<Login mode="signup" />} />
          <Route path="forgot-password" element={<ForgotPassword />} />
          <Route path="reset-password" element={<ResetPassword />} />
          <Route path="join" element={<Join />} />
          <Route path="m/:code" element={<CustomerPage />} />
          <Route path="member/login" element={<MemberLogin />} />
          <Route path="member/signup" element={<MemberSignup />} />
          <Route path="member/*" element={<MemberApp />} />
          <Route element={<RequireSession />}>
          <Route path="marina/map/edit" element={<LayoutEditor />} />
          <Route path="settings/layout/edit" element={<OldEditorLink />} />
          <Route path="settings/docks/layout" element={<OldEditorLink />} />
          <Route path="settings/layout" element={<OldEditorLink />} />
          <Route path="settings/docks" element={<Navigate to="/marina/docks" replace />} />
          <Route path="settings/customer-page" element={<Navigate to="/customers/member-page" replace />} />
          <Route path="settings/members" element={<Navigate to="/customers" replace />} />
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="marina" element={<Navigate to="/marina/map" replace />} />
            <Route path="marina/map" element={<MarinaMap />} />
            <Route path="marina/dock-walks" element={<DockWalksPage />} />
            <Route path="marina/dock-walks/:walkId" element={<DockWalkRun />} />
            <Route path="marina/observations" element={<Navigate to="/marina/review?type=findings" replace />} />
            <Route path="marina/float-plans" element={<FloatPlansPage />} />
            <Route path="marina/tasks" element={<TasksPage />} />
            <Route path="marina/review" element={<ReviewPage />} />
            <Route path="marina/docks" element={<DocksSlipsPage />} />
            <Route path="marina/customer-reports" element={<Navigate to="/marina/review?type=requests" replace />} />
            <Route path="customers" element={<CustomersPage />} />
            <Route path="customers/boats" element={<BoatsPage />} />
            <Route path="customers/leads" element={<LeadsPage />} />
            <Route path="customers/documents" element={<DocumentsPage />} />
            <Route path="marina/contacts" element={<ContactsPage />} />
            <Route path="customers/contacts" element={<Navigate to="/marina/contacts" replace />} />
            <Route path="customers/member-page" element={<MemberPage />} />
            <Route path="service" element={<WorkOrdersPage />} />
            <Route path="service/hours" element={<HoursPage />} />
            <Route path="dry-stack" element={<LaunchesPage />} />
            <Route path="dry-stack/rack" element={<RackPage />} />
            <Route path="dry-stack/log" element={<LaunchLogPage />} />
            <Route path="service/:id" element={<WorkOrderPage />} />
            <Route path="reservations" element={<ReservationsPage />} />
            <Route path="reservations/arrivals" element={<Navigate to="/reservations" replace />} />
            <Route path="reservations/departures" element={<Navigate to="/reservations?view=here" replace />} />
            <Route path="reservations/availability" element={<Navigate to="/reservations" replace />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="settings" element={<SettingsMarina />} />
            <Route path="settings/users" element={<SettingsUsers />} />
            <Route path="settings/preferences" element={<SettingsPreferences />} />
            <Route path="settings/rates" element={<SettingsRates />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
          </Route>
        </Routes>
    </BrowserRouter>
  );
}

/** the editor's earlier addresses, kept so saved links still work */
function OldEditorLink() {
  const loc = useLocation();
  return <Navigate to={`/marina/map/edit${loc.search}`} replace />;
}

/* Signed out: the home page shows the public site, every app page goes to the login. */
function RequireSession() {
  const session = useSession();
  const loc = useLocation();
  if (session === undefined) return <Splash />;
  if (session) {
    if (isCloud) return <CloudGate session={session}><Outlet /></CloudGate>;
    return <StoreProvider><Outlet /></StoreProvider>;
  }
  if (loc.pathname === "/") return <Landing />;
  return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
}
