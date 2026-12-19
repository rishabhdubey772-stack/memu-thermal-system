import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api';
import { useAuth } from '../../AuthContext';
import { StatusBadge } from '../../components/StatusBadge';

export default function TechnicianDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get('/dashboard/technician').then(r => setData(r.data)).catch(() => {});
  }, []);

  if (!data) return <div className="text-slate-500">Loading…</div>;

  const cards = [
    { label: 'New Inspection', value: '＋', to: '/technician/new', accent: 'bg-brand-600' },
    { label: 'Saved Drafts', value: data.drafts, to: '/technician/inspections?status=DRAFT' },
    { label: 'Submitted Records', value: data.submitted, to: '/technician/inspections?status=SUBMITTED' },
    { label: 'Correction Required', value: data.corrections, to: '/technician/inspections?status=CORRECTION_REQUIRED', warn: data.corrections > 0 },
    { label: 'Approved Inspections', value: data.approved, to: '/technician/inspections?status=APPROVED' },
    { label: 'Total Readings', value: data.totalReadings, to: '/technician/inspections' },
  ];

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-ink-900">Welcome, {user?.name}</h1>
        <p className="text-sm text-slate-500">Team: <b>{(() => { try { return JSON.parse(sessionStorage.getItem('memu_team_join'))?.name || user?.team?.name || 'Unassigned'; } catch { return user?.team?.name || 'Unassigned'; } })()}</b></p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-8">
        {cards.map(c => (
          <Link key={c.label} to={c.to} className={`card p-4 hover:shadow-md transition ${c.warn ? 'ring-2 ring-amber-400' : ''}`}>
            <div className={`text-2xl font-bold ${c.accent ? 'text-white bg-brand-600 w-10 h-10 rounded-lg flex items-center justify-center mb-2' : 'text-ink-900'}`}>{c.value}</div>
            <div className="text-xs font-semibold text-slate-600">{c.label}</div>
          </Link>
        ))}
      </div>

      <div className="card">
        <div className="px-5 py-4 border-b flex justify-between items-center">
          <h2 className="font-bold text-ink-900">Recent Inspections</h2>
          <Link to="/technician/inspections" className="text-sm text-brand-600 font-semibold">View all →</Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr>
              <th className="table-th">Session</th><th className="table-th">Rake</th><th className="table-th">Team</th><th className="table-th">Points</th><th className="table-th">Date</th><th className="table-th">Status</th>
            </tr></thead>
            <tbody>
              {data.recent.length === 0 && <tr><td colSpan="6" className="table-td text-center text-slate-500 py-8">No inspections yet. Start a new inspection.</td></tr>}
              {data.recent.map(s => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="table-td"><Link className="text-brand-600 font-medium" to={`/technician/inspections/${s.id}`}>{s.sessionCode}</Link></td>
                  <td className="table-td">{s.rake.rakeNumber}</td>
                  <td className="table-td">{s.team.name}</td>
                  <td className="table-td">{s._count.readings}</td>
                  <td className="table-td">{new Date(s.inspectionDate).toLocaleDateString()}</td>
                  <td className="table-td"><StatusBadge status={s.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
