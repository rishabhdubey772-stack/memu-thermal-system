import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api';

export default function AdminDashboard() {
  const [data, setData] = useState(null);
  useEffect(() => { api.get('/dashboard/admin').then(r => setData(r.data)).catch(() => {}); }, []);
  if (!data) return <div className="text-slate-500">Loading…</div>;

  const cards = [
    ['Users', data.users, '/admin/users'], ['Teams', data.teams, '/admin/users'],
    ['Rakes', data.rakes, '/admin/masters'], ['Inspection Points', data.points, '/admin/masters'],
    ['Inspection Sessions', data.sessions, '/supervisor/inspections'], ['Readings', data.readings, '/supervisor/inspections'],
    ['Reports Generated', data.reports, '/admin/reports'], ['Failed Sheet Syncs', data.syncFailed, '/admin/sync', data.syncFailed > 0],
    ['Audit Entries', data.auditCount, '/admin/audit'],
  ];

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink-900 mb-5">Admin Dashboard</h1>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        {cards.map(([label, value, to, warn]) => (
          <Link key={label} to={to} className={`card p-4 hover:shadow-md transition ${warn ? 'ring-2 ring-red-400' : ''}`}>
            <div className="text-2xl font-bold text-brand-700">{value}</div>
            <div className="text-xs font-semibold text-slate-600 mt-1">{label}</div>
          </Link>
        ))}
      </div>
      <div className="card p-5 mt-6">
        <h2 className="font-bold mb-2">System</h2>
        <p className="text-sm text-slate-600">Manage users, teams, rakes, inspection points, report recipients, Google Sheets sync and the audit log from the sidebar. PostgreSQL is the primary data store; Google Sheets is a synchronized reporting layer.</p>
      </div>
    </div>
  );
}
