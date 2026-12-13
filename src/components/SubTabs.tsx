import React from 'react';
// Sub-abas internas: cada função na sua aba curta, sem rolagem infinita.
export function SubTabs<T extends string>({
  tabs, active, onChange,
}: {
  tabs: { id: NoInfer<T>; label: string }[];
  active: T;
  onChange: (id: NoInfer<T>) => void;
}) {
  return (
    <nav aria-label="Seções" className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
      {tabs.map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          aria-current={active === t.id ? 'page' : undefined}
          className={`shrink-0 px-4 py-2.5 rounded-full text-sm font-semibold border transition-colors ${
            active === t.id
              ? 'bg-emerald-500 text-black border-emerald-500'
              : 'bg-white/5 text-zinc-400 border-white/10 hover:text-white'
          }`}
        >
          {t.label}
        </button>
      ))}
    </nav>
  );
}
