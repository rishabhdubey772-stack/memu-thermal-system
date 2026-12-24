import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api, { apiError } from '../../api';
import { useAuth } from '../../AuthContext';
import { StatusBadge } from '../../components/StatusBadge';

export default function SupervisorInspectionDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [session, setSession] = useState(null);
  const [selected, setSelected] = useState({});
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [reopenReason, setReopenReason] = useState('');

  async function load() {
    const r = await api.get(`/inspections/${id}`);
    setSession(r.data);
    const sel = {};
    r.data.readings.forEach(rd => { sel[rd.id] = rd.status !== 'REJECTED'; });
    setSelected(sel);
  }
  useEffect(() => { load().catch(e => setError(apiError(e))); }, [id]);

  if (!session) return <div className="text-slate-500">Loading…</div>;

  const reviewable = ['SUBMITTED', 'CORRECTION_REQUIRED'].includes(session.status);
  const canFinalApprove = session.status === 'APPROVED';
  const canReopen = ['LOCKED', 'FINAL_APPROVED', 'APPROVED'].includes(session.status);
  const selectedIds = Object.keys(selected).filter(k => selected[k]);

  async function review(action) {
    if (action !== 'APPROVE' && !remarks.trim()) return setError('Remarks are required.');
    setBusy(true); setError(''); setMsg('');
    try {
      await api.post(`/inspections/${id}/review`, {
        action,
        remarks: remarks.trim() || null,
        readingIds: action === 'APPROVE' ? selectedIds : undefined,
      });
      setMsg(`Inspection ${action.toLowerCase()}d.`);
      setRemarks('');
      await load();
    } catch (e) { setError(apiError(e)); } finally { setBusy(false); }
  }

  async function finalApprove() {
    setBusy(true); setError(''); setMsg('');
    try {
      await api.post(`/inspections/${id}/final-approve`, { remarks: remarks.trim() || null });
      setMsg('Final approval complete — records are now locked.');
      setRemarks('');
      await load();
    } catch (e) { setError(apiError(e)); } finally { setBusy(false); }
  }

  async function reopen() {
    if (!reopenReason.trim()) return setError('A reason is mandatory to reopen.');
    setBusy(true); setError(''); setMsg('');
    try {
      await api.post(`/inspections/${id}/reopen`, { reason: reopenReason.trim() });
      setMsg('Inspection reopened.');
      setReopenReason('');
      await load();
    } catch (e) { setError(apiError(e)); } finally { setBusy(false); }
  }

  async function deleteInspection() {
    if (!window.confirm(`Delete inspection ${session.sessionCode} and ALL its data (readings, history, approvals)? This cannot be undone.`)) return;
    setBusy(true); setError('');
    try {
      await api.delete(`/inspections/${id}`);
      navigate('/supervisor/inspections');
    } catch (e) { setError(apiError(e)); setBusy(false); }
  }

  return (
    <div className="max-w-5xl mx-auto">
      <button className="text-sm text-brand-600 font-semibold mb-3" onClick={() => navigate(-1)}>← Back</button>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-bold text-ink-900">{session.sessionCode}</h1>
          <p className="text-sm text-slate-500">Rake {session.rake.rakeNumber} • {session.team.name} • {new Date(session.inspectionDate).toLocaleDateString()} • Technician: {session.technician.name}</p>
        </div>
        <StatusBadge status={session.status} />
      </div>

      {error && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">{error}</div>}
      {msg && <div className="mb-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm px-4 py-3">{msg}</div>}

      <div className="card overflow-x-auto mb-5">
        <table className="w-full">
          <thead><tr>
            {reviewable && <th className="table-th">Include</th>}
            <th className="table-th">Point</th><th className="table-th">Max Temp (°C)</th><th className="table-th">Ambient (°C)</th><th className="table-th">ΔT (°C)</th><th className="table-th">Alert</th><th className="table-th">Status</th><th className="table-th">Supervisor Remark</th><th className="table-th">Entry Time</th>
          </tr></thead>
          <tbody>
            {session.readings.map(rd => (
              <tr key={rd.id} className={rd.status === 'CORRECTION_REQUIRED' ? 'bg-amber-50' : ''}>
                {reviewable && (
                  <td className="table-td">
                    <input type="checkbox" checked={!!selected[rd.id]} onChange={e => setSelected(s => ({ ...s, [rd.id]: e.target.checked }))} className="w-4 h-4" />
                  </td>
                )}
                <td className="table-td font-medium">{rd.point.pointCode}</td>
                <td className="table-td font-semibold">{rd.temperature} °C</td>
                <td className="table-td">{rd.ambientTemperature != null ? `${rd.ambientTemperature} °C` : '—'}</td>
                <td className="table-td font-semibold">
                  {rd.deltaTemp != null ? (
                    <span className={rd.alertStatus === 'ALERT' ? 'text-red-600' : rd.alertStatus === 'WARNING' ? 'text-amber-600' : 'text-emerald-600'}>{rd.deltaTemp} °C</span>
                  ) : '—'}
                </td>
                <td className="table-td">
                  {rd.alertStatus ? (
                    <span className={`text-xs font-bold px-2 py-0.5 rounded ${rd.alertStatus === 'ALERT' ? 'bg-red-100 text-red-700' : rd.alertStatus === 'WARNING' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>{rd.alertStatus}</span>
                  ) : '—'}
                </td>
                <td className="table-td"><StatusBadge status={rd.status} /></td>
                <td className="table-td text-xs text-slate-600 max-w-[220px]">
                  {rd.supervisorRemark || '—'}
                  {rd.entryRemark && <div className="text-amber-700 mt-0.5">Entry: {rd.entryRemark}</div>}
                </td>
                <td className="table-td text-xs">{new Date(rd.entryTimestamp).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Revisions */}
      {session.readings.some(r => r.revisions.length > 0) && (
        <div className="card p-5 mb-5">
          <h3 className="font-bold mb-3">Revision History</h3>
          {session.readings.filter(r => r.revisions.length).map(r => (
            <div key={r.id} className="mb-2 text-sm">
              <span className="font-semibold">{r.point.pointCode}:</span>
              {r.revisions.map(v => (
                <div key={v.id} className="ml-4 text-slate-600">
                  {v.oldValue ?? '—'} → {v.newValue} °C by {v.changedBy?.name} ({new Date(v.createdAt).toLocaleString()}) {v.reason ? `— ${v.reason}` : ''}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Corrections */}
      {session.correctionRequests?.length > 0 && (
        <div className="card p-5 mb-5">
          <h3 className="font-bold mb-3">Correction Requests</h3>
          {session.correctionRequests.map(c => (
            <div key={c.id} className="text-sm mb-1">
              • {c.reading?.point?.pointCode || 'Reading'} — “{c.remark}” <span className="text-xs text-slate-400">({new Date(c.createdAt).toLocaleString()}, {c.status})</span>
            </div>
          ))}
        </div>
      )}

      {/* Approval history */}
      <div className="card p-5 mb-5">
        <h3 className="font-bold mb-3">Approval History</h3>
        {session.approvals.map(a => (
          <div key={a.id} className="text-sm mb-1">
            • <b>{a.action}</b> by {a.supervisor?.name} ({new Date(a.createdAt).toLocaleString()}) {a.remarks ? `— ${a.remarks}` : ''}
          </div>
        ))}
      </div>

      {/* Actions */}
      {reviewable && (
        <div className="card p-5">
          <h3 className="font-bold mb-3">Review Actions</h3>
          <label className="label">Supervisor Remarks</label>
          <textarea className="input mb-4" rows="2" value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Add remarks (required for reject / correction)…" />
          <div className="flex flex-wrap gap-3">
            <button className="btn-success" disabled={busy || selectedIds.length === 0} onClick={() => review('APPROVE')}>
              Approve ({selectedIds.length} readings)
            </button>
            <button className="btn-danger" disabled={busy} onClick={() => review('REJECT')}>Reject</button>
            <button className="btn-secondary !border-amber-400 !text-amber-700" disabled={busy} onClick={() => review('REQUEST_CORRECTION')}>Request Correction</button>
          </div>
          <p className="text-xs text-slate-500 mt-3">Approve marks selected readings approved. Request Correction flags selected readings and notifies the technician. Reject rejects the inspection.</p>
        </div>
      )}

      {canFinalApprove && (
        <div className="card p-5 mt-4 border-emerald-300">
          <h3 className="font-bold mb-2 text-emerald-700">Final Approval</h3>
          <p className="text-sm text-slate-600 mb-3">Final approval permanently locks all readings in this inspection. Only an Admin can reopen it with a mandatory reason.</p>
          <button className="btn-success" disabled={busy} onClick={finalApprove}>Final Approve & Lock</button>
        </div>
      )}

      {user?.role === 'ADMIN' && (
        <div className="card p-5 mt-4 border-red-200">
          <h3 className="font-bold mb-2 text-red-700">Admin: Delete Inspection</h3>
          <p className="text-sm text-slate-600 mb-3">Permanently deletes this inspection and all its readings, revisions, approvals and history. This cannot be undone.</p>
          <button className="btn-danger" disabled={busy} onClick={deleteInspection}>Delete Inspection</button>
        </div>
      )}

      {canReopen && user?.role === 'ADMIN' && (
        <div className="card p-5 mt-4 border-red-200">
          <h3 className="font-bold mb-2 text-red-700">Admin: Reopen Inspection</h3>
          <label className="label">Reason (mandatory)</label>
          <input className="input mb-3" value={reopenReason} onChange={e => setReopenReason(e.target.value)} placeholder="Why is this being reopened?" />
          <button className="btn-danger" disabled={busy} onClick={reopen}>Reopen Inspection</button>
        </div>
      )}
    </div>
  );
}
