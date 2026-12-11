import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api';
import { StatusBadge } from '../../components/StatusBadge';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';

const PIE_COLORS = ['#16a34a', '#2563eb', '#d97706', '#dc2626'];

export default function SupervisorDashboard() {
  const [data, setData] = useState(null);
  const [activity, setActivity] = useState(null);

  useEffect(() => {
    api.get('/dashboard/supervisor').then(r => setData(r.data)).catch(() => {});
    api.get('/dashboard/supervisor/activity?days=7').then(r => setActivity(r.data)).catch(() => {});
  }, []);

  if (!data) return <div className="text-slate-500">Loading…</div>;

  const cards = [
    ['Total Rakes Inspected', data.rakesInspected],
    ['Inspection Sessions', data.sessions],
    ['Temperature Readings', data.readings],
    ['Technicians', data.technicians],
    ['Pending Approvals', data.pendingApprovals, data.pendingApprovals > 0],
    ['Approved', data.approved],
    ['Correction Required', data.correctionReq, data.correctionReq > 0],
    ['Rejected', data.rejected],
  ];

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink-900 mb-5">Supervisor Dashboard</h1>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        {cards.map(([label, value, warn]) => (
          <div key={label} className={`card p-4 ${warn ? 'ring-2 ring-amber-400' : ''}`}>
            <div className="text-2xl font-bold text-brand-700">{value}</div>
            <div className="text-xs font-semibold text-slate-600 mt-1">{label}</div>
          </div>
        ))}
      </div>

      <div className="card p-5 mb-6">
        <h2 className="font-bold text-ink-900 mb-4">Team-wise Performance</h2>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr>
              <th className="table-th">Team</th><th className="table-th">Technicians</th><th className="table-th">Sessions</th><th className="table-th">Readings</th><th className="table-th">Approved</th><th className="table-th">Pending</th><th className="table-th">Corr. Req.</th><th className="table-th">Rejected</th><th className="table-th">Avg Temp</th>
            </tr></thead>
            <tbody>
              {data.teamStats.map(t => (
                <tr key={t.team} className="hover:bg-slate-50">
                  <td className="table-td font-semibold">{t.team}</td>
                  <td className="table-td">{t.technicians}</td>
                  <td className="table-td">{t.sessions}</td>
                  <td className="table-td">{t.readings}</td>
                  <td className="table-td text-emerald-600 font-medium">{t.approved}</td>
                  <td className="table-td text-blue-600">{t.pending}</td>
                  <td className="table-td text-amber-600">{t.correctionRequired}</td>
                  <td className="table-td text-red-600">{t.rejected}</td>
                  <td className="table-td">{t.avgTemperature} °C</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {activity && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
          <div className="card p-5">
            <h3 className="font-bold mb-3">Daily Inspection Activity (7 days)</h3>
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={activity.daily}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" fontSize={11} />
                <YAxis allowDecimals={false} fontSize={11} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="readings" stroke="#2563eb" name="Readings" strokeWidth={2} />
                <Line type="monotone" dataKey="sessions" stroke="#7c3aed" name="Sessions" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="card p-5">
            <h3 className="font-bold mb-3">Approval Status (7 days)</h3>
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie data={activity.approvalStatus} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={2}>
                  {activity.approvalStatus.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="card p-5">
        <div className="flex justify-between items-center mb-3">
          <h2 className="font-bold">Recent Inspections</h2>
          <Link to="/supervisor/inspections" className="text-sm text-brand-600 font-semibold">View all →</Link>
        </div>
        <RecentList />
      </div>
    </div>
  );
}

function RecentList() {
  const [sessions, setSessions] = useState([]);
  useEffect(() => { api.get('/inspections?limit=8').then(r => setSessions(r.data.sessions)).catch(() => {}); }, []);
  if (!sessions.length) return <p className="text-sm text-slate-500 py-4">No inspections yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead><tr><th className="table-th">Session</th><th className="table-th">Rake</th><th className="table-th">Team</th><th className="table-th">Technician</th><th className="table-th">Points</th><th className="table-th">Status</th></tr></thead>
        <tbody>
          {sessions.map(s => (
            <tr key={s.id} className="hover:bg-slate-50">
              <td className="table-td"><Link className="text-brand-600 font-medium" to={`/supervisor/inspections/${s.id}`}>{s.sessionCode}</Link></td>
              <td className="table-td">{s.rake.rakeNumber}</td>
              <td className="table-td">{s.team.name}</td>
              <td className="table-td">{s.technician.name}</td>
              <td className="table-td">{s._count.readings}</td>
              <td className="table-td"><StatusBadge status={s.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
