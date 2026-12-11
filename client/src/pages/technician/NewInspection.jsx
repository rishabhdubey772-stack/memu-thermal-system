import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { apiError } from '../../api';
import { useAuth } from '../../AuthContext';

export default function NewInspection() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [rakes, setRakes] = useState([]);
  const [points, setPoints] = useState([]);
  const [rakeId, setRakeId] = useState('');
  const [inspectionDate, setInspectionDate] = useState(new Date().toISOString().slice(0, 10));
  const [rows, setRows] = useState([{ pointId: '', temperature: '' }]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(null);

  useEffect(() => {
    api.get('/rakes').then(r => setRakes(r.data.filter(x => x.isActive))).catch(() => {});
    api.get('/points').then(r => setPoints(r.data)).catch(() => {});
  }, []);

  const usedPoints = useMemo(() => new Set(rows.map(r => r.pointId).filter(Boolean)), [rows]);

  function updateRow(i, field, value) {
    setRows(rs => rs.map((r, idx) => idx === i ? { ...r, [field]: value } : r));
  }
  function addRow() { setRows(rs => [...rs, { pointId: '', temperature: '' }]); }
  function removeRow(i) { setRows(rs => rs.filter((_, idx) => idx !== i)); }

  const valid = rakeId && rows.every(r => r.pointId && r.temperature !== '' && Number.isFinite(Number(r.temperature)));

  async function save(submit = false) {
    setError('');
    if (!rakeId) return setError('Please select a Rake Number.');
    if (rows.some(r => !r.pointId)) return setError('Every row needs a Point ID.');
    if (rows.some(r => r.temperature === '' || !Number.isFinite(Number(r.temperature)))) return setError('Temperature must be a valid number for every row.');
    const dup = rows.map(r => r.pointId).filter((v, i, a) => a.indexOf(v) !== i);
    if (dup.length) return setError(`Duplicate Point ID(s): ${dup.join(', ')}`);

    setBusy(true);
    try {
      const res = await api.post('/inspections', {
        rakeId,
        inspectionDate,
        readings: rows.map(r => ({ pointId: r.pointId, temperature: Number(r.temperature) })),
      });
      if (submit) {
        await api.post(`/inspections/${res.data.id}/submit`);
        setSaved('submitted');
      } else {
        setSaved('draft');
      }
      setTimeout(() => navigate(submit ? '/technician/inspections' : `/technician/inspections/${res.data.id}`), 800);
    } catch (err) {
      setError(apiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto">
      <h1 className="text-2xl font-bold text-ink-900 mb-1">New Inspection</h1>
      <p className="text-sm text-slate-500 mb-6">Team: <b>{user?.team?.name}</b> • Technician: <b>{user?.name}</b></p>

      {error && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">{error}</div>}
      {saved && <div className="mb-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm px-4 py-3">
        {saved === 'submitted' ? 'Inspection submitted for supervisor review.' : 'Draft saved.'} Redirecting…
      </div>}

      <div className="card p-5 mb-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Rake Number *</label>
            <select className="input" value={rakeId} onChange={e => setRakeId(e.target.value)}>
              <option value="">Select rake…</option>
              {rakes.map(r => <option key={r.id} value={r.id}>{r.rakeNumber}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Inspection Date</label>
            <input className="input" type="date" value={inspectionDate} onChange={e => setInspectionDate(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="card p-5">
        <div className="flex justify-between items-center mb-3">
          <h2 className="font-bold text-ink-900">Inspection Points & Readings</h2>
          <button className="btn-secondary !py-2 !px-3 text-sm" onClick={addRow}>+ Add Point</button>
        </div>
        <div className="space-y-3">
          {rows.map((row, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-end">
              <div>
                <label className="label">Point ID</label>
                <select className="input" value={row.pointId} onChange={e => updateRow(i, 'pointId', e.target.value)}>
                  <option value="">Select point…</option>
                  {points.map(p => (
                    <option key={p.id} value={p.id} disabled={usedPoints.has(p.id) && row.pointId !== p.id}>
                      {p.pointCode}{p.team ? ` (${p.team.name})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Temperature (°C)</label>
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  inputMode="decimal"
                  placeholder="e.g. 42.5"
                  value={row.temperature}
                  onChange={e => updateRow(i, 'temperature', e.target.value)}
                />
              </div>
              <button className="btn-danger !px-3 !py-2.5" onClick={() => removeRow(i)} disabled={rows.length === 1}>✕</button>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-5 flex flex-col sm:flex-row gap-3">
        <button className="btn-secondary flex-1 !py-3" disabled={!valid || busy} onClick={() => save(false)}>
          Save Draft
        </button>
        <button className="btn-primary flex-1 !py-3" disabled={!valid || busy} onClick={() => save(true)}>
          {busy ? 'Saving…' : 'Submit for Review'}
        </button>
      </div>
      <p className="text-xs text-slate-500 mt-3 text-center">Entry date & time are recorded automatically by the server. Each Point ID creates a separate reading record.</p>
    </div>
  );
}
