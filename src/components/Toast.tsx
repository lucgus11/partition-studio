import { useStore } from '../store/useStore';

export function Toast() {
  const t = useStore((s) => s.toast);
  if (!t) return null;
  return (
    <div role={t.kind === 'error' ? 'alert' : 'status'} className={`fixed bottom-24 left-1/2 z-[60] max-w-[92vw] -translate-x-1/2 rounded-xl px-4 py-2.5 text-sm shadow-xl ${t.kind === 'error' ? 'bg-red-600 text-white' : 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'}`}>
      {t.text}
    </div>
  );
}
