import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icons';

export interface MenuItem { label: string; hint?: string; onClick: () => void; disabled?: boolean; danger?: boolean; sep?: boolean }

export function Menu({ label, icon, items }: { label: string; icon?: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const toggle = () => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - 246)), top: r.bottom + 4 });
    setOpen(!open);
  };
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', off);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', off);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button className="btn" aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
        {icon && <Icon name={icon} />}
        <span className="hidden md:inline">{label}</span>
        <Icon name="chevron" size={14} />
      </button>
      {open && (
        <div role="menu" style={{ left: pos.left, top: pos.top, maxHeight: `calc(100vh - ${pos.top + 8}px)` }} className="fixed z-[60] min-w-[230px] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-900">
          {items.map((it, i) =>
            it.sep ? (
              <div key={i} className="my-1 h-px bg-slate-200 dark:bg-slate-700" />
            ) : (
              <button key={i} role="menuitem" disabled={it.disabled} onClick={() => { setOpen(false); it.onClick(); }} className={`flex w-full items-center justify-between gap-6 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-slate-800 ${it.danger ? 'text-red-500' : ''}`}>
                {it.label}
                {it.hint && <span className="text-xs text-slate-400">{it.hint}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
