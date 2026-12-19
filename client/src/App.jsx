import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './AuthContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import TechnicianDashboard from './pages/technician/Dashboard';
import NewInspection from './pages/technician/NewInspection';
import MyInspections from './pages/technician/MyInspections';
import InspectionDetail from './pages/technician/InspectionDetail';
import SupervisorDashboard from './pages/supervisor/Dashboard';
import SupervisorInspections from './pages/supervisor/Inspections';
import SupervisorInspectionDetail from './pages/supervisor/InspectionDetail';
import SupervisorReports from './pages/supervisor/Reports';
import AdminDashboard from './pages/admin/Dashboard';
import AdminUsers from './pages/admin/Users';
import AdminMasters from './pages/admin/Masters';
import AdminRecipients from './pages/admin/Recipients';
import AdminReports from './pages/admin/Reports';
import AdminSync from './pages/admin/Sync';
import AdminAudit from './pages/admin/Audit';
import Rakes from './pages/Rakes';

function RequireRole({ roles, children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center text-slate-500">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to={`/${user.role.toLowerCase()}`} replace />;
  return children;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={`/${user.role.toLowerCase()}`} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<HomeRedirect />} />
      <Route element={<RequireRole roles={['TECHNICIAN', 'SUPERVISOR', 'ADMIN']}><Layout /></RequireRole>}>
        <Route path="/technician" element={<RequireRole roles={['TECHNICIAN']}><TechnicianDashboard /></RequireRole>} />
        <Route path="/technician/new" element={<RequireRole roles={['TECHNICIAN']}><NewInspection /></RequireRole>} />
        <Route path="/technician/inspections" element={<RequireRole roles={['TECHNICIAN']}><MyInspections /></RequireRole>} />
        <Route path="/technician/inspections/:id" element={<RequireRole roles={['TECHNICIAN']}><InspectionDetail /></RequireRole>} />
        <Route path="/technician/rakes" element={<RequireRole roles={['TECHNICIAN']}><Rakes /></RequireRole>} />
        <Route path="/supervisor" element={<RequireRole roles={['SUPERVISOR', 'ADMIN']}><SupervisorDashboard /></RequireRole>} />
        <Route path="/supervisor/inspections" element={<RequireRole roles={['SUPERVISOR', 'ADMIN']}><SupervisorInspections /></RequireRole>} />
        <Route path="/supervisor/inspections/:id" element={<RequireRole roles={['SUPERVISOR', 'ADMIN']}><SupervisorInspectionDetail /></RequireRole>} />
        <Route path="/supervisor/reports" element={<RequireRole roles={['SUPERVISOR', 'ADMIN']}><SupervisorReports /></RequireRole>} />
        <Route path="/supervisor/rakes" element={<RequireRole roles={['SUPERVISOR', 'ADMIN']}><Rakes /></RequireRole>} />
        <Route path="/admin" element={<RequireRole roles={['ADMIN']}><AdminDashboard /></RequireRole>} />
        <Route path="/admin/users" element={<RequireRole roles={['ADMIN']}><AdminUsers /></RequireRole>} />
        <Route path="/admin/masters" element={<RequireRole roles={['ADMIN']}><AdminMasters /></RequireRole>} />
        <Route path="/admin/recipients" element={<RequireRole roles={['ADMIN']}><AdminRecipients /></RequireRole>} />
        <Route path="/admin/reports" element={<RequireRole roles={['ADMIN']}><AdminReports /></RequireRole>} />
        <Route path="/admin/sync" element={<RequireRole roles={['ADMIN']}><AdminSync /></RequireRole>} />
        <Route path="/admin/audit" element={<RequireRole roles={['ADMIN']}><AdminAudit /></RequireRole>} />
        <Route path="/admin/rakes" element={<RequireRole roles={['ADMIN']}><Rakes /></RequireRole>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
