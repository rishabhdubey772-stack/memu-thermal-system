import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api, { apiError } from '../../api';
import { StatusBadge } from '../../components/StatusBadge';

export default function InspectionDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [session, setSession] = useState(null);
  const [editRows, setEditRows] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const r = await api.get(`/inspections/${id}`);
    setSession(r.data);
    setEditRows(r.data.readings.map(rd => ({ pointId: rd.point.id, pointCode: rd.point.pointCode, temperature: rd.temperature, ambientTemperature: rd.ambientTemperature ?? '', entryRemark: rd.entryRemark || '', readingId: rd.id, status: rd.status, remark: rd.supervisorRemark })));
  }
  useEffect(() => { load().catch(e => setError(apiError(e))); }, [id]);

  if (error && !session) return <div className="text-red-600">{error}</div>;
  if (!session) return <div className="text-slate-500">Loading…</div>;

  const editable = ['DRAFT', 'CORRECTION_REQUIRED'].includes(session.status);
  const locked = ['LOCKED', 'FINAL_APPROVED'].includes(session.status);

  async function saveEdits() {
    setBusy(true); setError(''); setMsg('');
    if (editRows.some(r => r.temperature !== '' && r.ambientTemperature !== '' && r.ambientTemperature != null && Number(r.temperature) < Number(r.ambientTemperature))) {
      setBusy(false);
      return setError('Max temperature cannot be less than ambient temperature. Please correct the highlighted row(s).');
    }
    try {
      await api.put(`/inspections/${id}`, {
        readings: editRows.map(r => ({ pointId: r.pointId, temperature: Number(r.temperature), ambientTemperature: r.ambientTemperature === '' ? null : Number(r.ambientTemperature), entryRemark: (r.entryRemark || '').trim() || null, reason: r.status === 'CORRECTION_REQUIRED' ? 'Correction resubmission' : 'Draft edit' })),
      });
      setMsg('Changes saved.');
      await load();
    } catch (e) { setError(apiError(e)); } finally { setBusy(false); }
  }

  async function submit() {
    setBusy(true); setError(''); setMsg('');
    try {
      await api.post(`/inspections/${id}/submit`);
      setMsg('Inspection submitted for review.');
      await load();
    } catch (e) { setError(apiError(e)); } finally { setBusy(false); }
  }

  const flaggedCount = session.readings.filter(r => r.status === 'CORRECTION_REQUIRED').length;

  return (
    <div className="max-w-4xl mx-auto">
      <button className="text-sm text-brand-600 font-semibold mb-3" onClick={() => navigate(-1)}>← Back</button>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-bold text-ink-900">{session.sessionCode}</h1>
          <p className="text-sm text-slate-500">Rake {session.rake.rakeNumber} • {session.team.name} • {new Date(session.inspectionDate).toLocaleDateString()} • by {session.technician.name}</p>
        </div>
        <StatusBadge status={session.status} />
      </div>

      {error && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">{error}</div>}
      {msg && <div className="mb-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm px-4 py-3">{msg}</div>}
      {session.status === 'CORRECTION_REQUIRED' && (
        <div className="mb-4 rounded-lg bg-amber-50 border border-amber-300 text-amber-800 text-sm px-4 py-3">
          ⚠ Supervisor requested corrections on {flaggedCount} reading(s). Edit the flagged temperatures below and resubmit.
        </div>
      )}

      <div className="card overflow-x-auto mb-5">
        <table className="w-full">
          <thead><tr>
            <th className="table-th">Point</th><th className="table-th">Max Temp (°C)</th><th className="table-th">Ambient (°C)</th><th className="table-th">ΔT (°C)</th><th className="table-th">Entry Remark</th><th className="table-th">Status</th><th className="table-th">Supervisor Remark</th><th className="table-th">Entry Time</th>
          </tr></thead>
          <tbody>
            {session.readings.map((rd, i) => (
              <tr key={rd.id} className={rd.status === 'CORRECTION_REQUIRED' ? 'bg-amber-50' : ''}>
                <td className="table-td font-medium">{rd.point.pointCode}</td>
                <td className="table-td">
                  {editable ? (
                    <input className="input !w-24 !py-1.5" type="number" step="0.1" value={editRows[i]?.temperature ?? ''}
                      onChange={e => setEditRows(rows => rows.map((r, j) => j === i ? { ...r, temperature: e.target.value } : r))} />
                  ) : `${rd.temperature} °C`}
                </td>
                <td className="table-td">
                  {editable ? (
                    <input className="input !w-24 !py-1.5" type="number" step="0.1" value={editRows[i]?.ambientTemperature ?? ''}
                      onChange={e => setEditRows(rows => rows.map((r, j) => j === i ? { ...r, ambientTemperature: e.target.value } : r))} />
                  ) : (rd.ambientTemperature != null ? `${rd.ambientTemperature} °C` : '—')}
                </td>
                <td className="table-td font-semibold">
                  {(() => {
                    const t = editable ? editRows[i]?.temperature : rd.temperature;
                    const a = editable ? editRows[i]?.ambientTemperature : rd.ambientTemperature;
                    const d = t !== '' && t != null && a !== '' && a != null ? Number((Number(t) - Number(a)).toFixed(1)) : null;
                    if (d == null) return '—';
                    if (d < 0) return <span className="text-red-600 font-bold">{d} °C ⛔ INVALID</span>;
                    if (d > 25) return <span className="text-red-600">{d} °C ⚠ ALERT</span>;
                    if (d === 25) return <span className="text-amber-600">{d} °C ⚠ WARNING</span>;
                    return <span className="text-emerald-600">{d} °C</span>;
                  })()}
                </td>
                <td className="table-td">
                  {editable ? (() => {
                    const t = editRows[i]?.temperature, a = editRows[i]?.ambientTemperature;
                    const d = t !== '' && t != null && a !== '' && a != null ? Number((Number(t) - Number(a)).toFixed(1)) : null;
                    return d != null && d >= 25 ? (
                      <input className="input !w-32 !py-1.5" value={editRows[i]?.entryRemark ?? ''} placeholder="Remark (required)"
                        onChange={e => setEditRows(rows => rows.map((r, j) => j === i ? { ...r, entryRemark: e.target.value } : r))} />
                    ) : <span className="text-xs text-slate-400">—</span>;
                  })() : (
                    rd.entryRemark ? <span className="text-xs text-amber-700">{rd.entryRemark}</span> : '—'
                  )}
                </td>
                <td className="table-td"><StatusBadge status={rd.status} /></td>
                <td className="table-td text-xs text-slate-600 max-w-[200px] truncate">{rd.supervisorRemark || '—'}</td>
                <td className="table-td text-xs">{new Date(rd.entryTimestamp).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Correction history */}
      {session.readings.some(r => r.corrections.length > 0) && (
        <div className="card p-5 mb-5">
          <h3 className="font-bold mb-3">Correction History</h3>
          {session.readings.filter(r => r.corrections.length).map(r => (
            <div key={r.id} className="mb-3 text-sm">
              <div className="font-semibold">{r.point.pointCode}</div>
              {r.corrections.map(c => (
                <div key={c.id} className="text-slate-600 ml-3">• {c.remark} <span className="text-xs text-slate-400">({new Date(c.createdAt).toLocaleString()} — {c.status})</span></div>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Approval timeline */}
      <div className="card p-5 mb-5">
        <h3 className="font-bold mb-3">History</h3>
        <div className="space-y-2">
          {session.submissionHistory.map(h => (
            <div key={h.id} className="text-sm flex gap-3">
              <span className="text-slate-400 w-36 flex-shrink-0">{new Date(h.createdAt).toLocaleString()}</span>
              <span><b>{h.action}</b> by {h.actor?.name} {h.details ? `— ${h.details}` : ''}</span>
            </div>
          ))}
        </div>
      </div>

      {editable && (
        <div className="flex flex-col sm:flex-row gap-3">
          <button className="btn-secondary flex-1" disabled={busy} onClick={saveEdits}>Save Changes</button>
          <button className="btn-primary flex-1" disabled={busy || flaggedCount > 0} onClick={submit}>
            {session.status === 'CORRECTION_REQUIRED' ? 'Resubmit for Review' : 'Submit for Review'}
          </button>
        </div>
      )}
      {locked && <p className="text-sm text-slate-500 text-center">This inspection is locked and cannot be edited.</p>}
    </div>
  );
}
