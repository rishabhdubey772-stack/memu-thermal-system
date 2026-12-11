import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../../api';
import { StatusBadge } from '../../components/StatusBadge';

const STATUSES = ['', 'DRAFT', 'SUBMITTED', 'CORRECTION_REQUIRED', 'APPROVED', 'REJECTED', 'LOCKED'];

export default function MyInspections() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState({ sessions: [], total: 0 });
  const [page, setPage] = useState(1);
  const status = params.get('status') || '';

  useEffect(() => {
    const qs = new URLSearchParams({ page, limit: 15 });
    if (status) qs.set('status', status);
    api.get(`/inspections?${qs}`).then(r => setData(r.data)).catch(() => {});
  }, [page, status]);

  const pages = Math.ceil(data.total / 15);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h1 className="text-2xl font-bold text-ink-900">My Inspections</h1>
        <select className="input !w-auto" value={status} onChange={e => { setParams(e.target.value ? { status: e.target.value } : {}); setPage(1); }}>
          {STATUSES.map(s => <option key={s} value={s}>{s ? s.replace(/_/g, ' ') : 'All statuses'}</option>)}
        </select>
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead><tr>
            <th className="table-th">Session</th><th className="table-th">Rake</th><th className="table-th">Team</th><th className="table-th">Points</th><th className="table-th">Date</th><th className="table-th">Status</th><th className="table-th"></th>
          </tr></thead>
          <tbody>
            {data.sessions.length === 0 && <tr><td colSpan="7" className="table-td text-center text-slate-500 py-8">No inspections found.</td></tr>}
            {data.sessions.map(s => (
              <tr key={s.id} className="hover:bg-slate-50">
                <td className="table-td font-medium">{s.sessionCode}</td>
                <td className="table-td">{s.rake.rakeNumber}</td>
                <td className="table-td">{s.team.name}</td>
                <td className="table-td">{s._count.readings}</td>
                <td className="table-td">{new Date(s.inspectionDate).toLocaleDateString()}</td>
                <td className="table-td"><StatusBadge status={s.status} /></td>
                <td className="table-td"><Link className="text-brand-600 font-semibold text-sm" to={`/technician/inspections/${s.id}`}>Open</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex justify-center gap-2 mt-4">
          <button className="btn-secondary" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>← Prev</button>
          <span className="self-center text-sm text-slate-600">Page {page} / {pages}</span>
          <button className="btn-secondary" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Next →</button>
        </div>
      )}
    </div>
  );
}
