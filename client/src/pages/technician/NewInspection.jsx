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
  const [rows, setRows] = useState([{ pointId: '', temperature: '', ambientTemperature: '', entryRemark: '' }]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(null);

  const joinedTeam = (() => { try { return JSON.parse(sessionStorage.getItem('memu_team_join')); } catch { return null; } })();

  useEffect(() => {
    api.get('/rakes').then(r => setRakes(r.data.filter(x => x.isActive))).catch(() => {});
    api.get(`/points${joinedTeam ? `?teamId=${joinedTeam.id}` : ''}`).then(r => setPoints(r.data)).catch(() => {});
  }, []);

  const usedPoints = useMemo(() => new Set(rows.map(r => r.pointId).filter(Boolean)), [rows]);

  function updateRow(i, field, value) {
    setRows(rs => rs.map((r, idx) => idx === i ? { ...r, [field]: value } : r));
  }
  function addRow() { setRows(rs => [...rs, { pointId: '', temperature: '', ambientTemperature: '', entryRemark: '' }]); }
  function removeRow(i) { setRows(rs => rs.filter((_, idx) => idx !== i)); }

  const numOk = v => v !== '' && Number.isFinite(Number(v));
  const deltaOf = r => (!numOk(r.temperature) || !numOk(r.ambientTemperature)) ? null : Number((Number(r.temperature) - Number(r.ambientTemperature)).toFixed(1));
  const needsRemark = r => { const d = deltaOf(r); return d != null && d >= 25; };
  const isInvalid = r => { const d = deltaOf(r); return d != null && d < 0; };
  const valid = rakeId && rows.every(r => r.pointId && numOk(r.temperature) && numOk(r.ambientTemperature) && !isInvalid(r) && (!needsRemark(r) || (r.entryRemark || '').trim() !== ''));

  async function save(submit = false) {
    setError('');
    if (!rakeId) return setError('Please select a Rake Number.');
    if (rows.some(r => !r.pointId)) return setError('Every row needs a Point ID.');
    if (rows.some(r => !numOk(r.temperature) || !numOk(r.ambientTemperature))) return setError('Max temperature and ambient temperature must be valid numbers for every row.');
    if (rows.some(isInvalid)) return setError('Max temperature cannot be less than ambient temperature. Please correct the highlighted row(s).');
    if (rows.some(r => needsRemark(r) && !(r.entryRemark || '').trim())) return setError('A remark is required for every row where ΔT is 25°C or above.');
    const dup = rows.map(r => r.pointId).filter((v, i, a) => a.indexOf(v) !== i);
    if (dup.length) return setError(`Duplicate Point ID(s): ${dup.join(', ')}`);

    setBusy(true);
    try {
      const res = await api.post('/inspections', {
        rakeId,
        inspectionDate,
        teamId: joinedTeam?.id || undefined,
        readings: rows.map(r => ({ pointId: r.pointId, temperature: Number(r.temperature), ambientTemperature: Number(r.ambientTemperature), entryRemark: (r.entryRemark || '').trim() || null })),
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

  const displayTeam = joinedTeam?.name || user?.team?.name;

  return (
    <div className="max-w-3xl mx-auto">
      <h1 className="text-2xl font-bold text-ink-900 mb-1">New Inspection</h1>
      <p className="text-sm text-slate-500 mb-6">Team: <b>{displayTeam}</b> • Technician: <b>{user?.name}</b></p>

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
          {rows.map((row, i) => {
            const d = deltaOf(row);
            const invalid = d != null && d < 0;
            const level = invalid ? 'invalid' : d == null ? null : d > 25 ? 'alert' : d === 25 ? 'warning' : 'normal';
            const badge = level === 'invalid'
              ? <span className="text-red-600 font-bold">⛔ INVALID — Max temp is below Ambient</span>
              : level === 'alert'
              ? <span className="text-red-600 font-bold">⚠ ALERT (&gt;25°C)</span>
              : level === 'warning'
              ? <span className="text-amber-600 font-bold">⚠ WARNING (=25°C)</span>
              : <span className="text-emerald-600 font-semibold">NORMAL (&lt;25°C)</span>;
            return (
            <div key={i} className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_1fr_auto] gap-2 items-end">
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
                <label className="label">Max Temp (°C) *</label>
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
              <div>
                <label className="label">Ambient Temp (°C) *</label>
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  inputMode="decimal"
                  placeholder="e.g. 30.0"
                  value={row.ambientTemperature}
                  onChange={e => updateRow(i, 'ambientTemperature', e.target.value)}
                />
              </div>
              <button className="btn-danger !px-3 !py-2.5" onClick={() => removeRow(i)} disabled={rows.length === 1}>✕</button>
              {d != null && (
                <div className="col-span-2 sm:col-span-4 -mt-1 text-xs">
                  ΔT = <b>{d} °C</b>{' '}{badge}
                </div>
              )}
              {(level === 'alert' || level === 'warning') && (
                <div className="col-span-2 sm:col-span-4 -mt-1">
                  <label className="label !mb-1">Entry Remark {level === 'alert' ? '(required — ΔT above 25°C)' : '(required — ΔT at 25°C)'}</label>
                  <input
                    className="input"
                    value={row.entryRemark}
                    onChange={e => updateRow(i, 'entryRemark', e.target.value)}
                    placeholder="Reason / observation for this reading…"
                  />
                </div>
              )}
            </div>
            );
          })}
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
