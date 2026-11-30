import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { StoreProvider } from "./data/store";
import { Layout } from "./components/Layout";
import Dashboard from "./pages/Dashboard";
import MarinaMap from "./pages/MarinaMap";
import { DockWalkRun, DockWalksPage } from "./pages/DockWalks";
import { TasksPage } from "./pages/MarinaWork";
import ReviewPage from "./pages/Review";
import { BoatsPage, ContactsPage, CustomersPage, LeadsPage } from "./pages/People";
import { ReservationsPage } from "./pages/Reservations";
import ReportsPage from "./pages/Reports";
import FloatPlansPage from "./pages/FloatPlans";
import LayoutEditor, { SettingsLayout } from "./pages/LayoutEditor";
import Landing from "./pages/public/Landing";
import CustomerPage from "./pages/public/CustomerPage";
import Login, { ForgotPassword, Join, ResetPassword } from "./pages/public/Login";
import { CloudGate, Splash } from "./components/CloudGate";
import { isCloud } from "./lib/supabase";
import { useSession } from "./lib/auth";
import { SettingsCustomerPage, SettingsDocks, SettingsMembers, SettingsMarina, SettingsPreferences, SettingsUsers } from "./pages/Settings";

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
          <Route element={<RequireSession />}>
          <Route path="settings/layout/edit" element={<LayoutEditor />} />
          <Route path="settings/docks/layout" element={<OldEditorLink />} />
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
            <Route path="marina/customer-reports" element={<Navigate to="/marina/review?type=requests" replace />} />
            <Route path="customers" element={<CustomersPage />} />
            <Route path="customers/boats" element={<BoatsPage />} />
            <Route path="customers/leads" element={<LeadsPage />} />
            <Route path="customers/contacts" element={<ContactsPage />} />
            <Route path="reservations" element={<ReservationsPage />} />
            <Route path="reservations/arrivals" element={<Navigate to="/reservations" replace />} />
            <Route path="reservations/departures" element={<Navigate to="/reservations?view=here" replace />} />
            <Route path="reservations/availability" element={<Navigate to="/reservations" replace />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="settings" element={<SettingsMarina />} />
            <Route path="settings/layout" element={<SettingsLayout />} />
            <Route path="settings/docks" element={<SettingsDocks />} />
            <Route path="settings/users" element={<SettingsUsers />} />
            <Route path="settings/preferences" element={<SettingsPreferences />} />
            <Route path="settings/customer-page" element={<SettingsCustomerPage />} />
            <Route path="settings/members" element={<SettingsMembers />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
          </Route>
        </Routes>
    </BrowserRouter>
  );
}

/** the editor's first address, kept so saved links still work */
function OldEditorLink() {
  const loc = useLocation();
  return <Navigate to={`/settings/layout/edit${loc.search}`} replace />;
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
