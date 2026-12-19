import RakeManager from '../components/RakeManager';

export default function Rakes() {
  return (
    <div>
      <h1 className="text-2xl font-bold text-ink-900 mb-1">Rake Management</h1>
      <p className="text-sm text-slate-500 mb-4">Add, edit, activate/deactivate or delete rakes. Remarks have no word limit.</p>
      <RakeManager />
    </div>
  );
}
