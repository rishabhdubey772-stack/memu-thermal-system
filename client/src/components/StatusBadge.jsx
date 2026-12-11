export function StatusBadge({ status }) {
  const map = {
    DRAFT: 'bg-slate-100 text-slate-600',
    SUBMITTED: 'bg-blue-100 text-blue-700',
    CORRECTION_REQUIRED: 'bg-amber-100 text-amber-700',
    APPROVED: 'bg-emerald-100 text-emerald-700',
    REJECTED: 'bg-red-100 text-red-700',
    FINAL_APPROVED: 'bg-emerald-600 text-white',
    LOCKED: 'bg-slate-700 text-white',
    PENDING: 'bg-blue-100 text-blue-700',
    GENERATED: 'bg-slate-100 text-slate-600',
    SENT: 'bg-emerald-100 text-emerald-700',
    FAILED: 'bg-red-100 text-red-700',
    PARTIAL: 'bg-amber-100 text-amber-700',
    SYNCED: 'bg-emerald-100 text-emerald-700',
    OPEN: 'bg-amber-100 text-amber-700',
    RESOLVED: 'bg-emerald-100 text-emerald-700',
  };
  const label = String(status || '').replace(/_/g, ' ');
  return <span className={`badge ${map[status] || 'bg-slate-100 text-slate-600'}`}>{label}</span>;
}
