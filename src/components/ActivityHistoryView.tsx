import { useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import type { ActivityLog } from '../types/nexus.ts';
import type { Translations } from '../lib/i18n.ts';
import { StatusIndicator } from './StatusIndicator.tsx';

interface ActivityHistoryViewProps {
  t: Translations;
  activities: ActivityLog[];
  onClearHistory: () => Promise<void>;
}

export function ActivityHistoryView({
  t,
  activities,
  onClearHistory,
}: ActivityHistoryViewProps) {
  const [category, setCategory] = useState<string>('all');
  const [search, setSearch] = useState('');

  const categories = ['all', 'auth', 'vault', 'browser', 'ai', 'security'] as const;

  const filtered = activities.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.action.toLowerCase().includes(q) ||
      item.details.toLowerCase().includes(q) ||
      item.accountLabel.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            {t.history.title}
          </h1>
          <p className="text-sm text-slate-600 mt-1">{t.history.subtitle}</p>
        </div>

        {activities.length > 0 && (
          <button
            type="button"
            onClick={() => void onClearHistory()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl nexus-btn-ghost text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-600" />
            <span>{t.history.clearHistory}</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 nexus-panel rounded-xl">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                category === cat
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              {t.history.categories[cat]}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.common.searchPlaceholder}
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-white border border-slate-300 focus:border-blue-600 focus:outline-none text-xs text-slate-900 placeholder:text-slate-400"
          />
        </div>
      </div>

      {/* Audit Table */}
      <div className="rounded-2xl nexus-panel overflow-x-auto">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">{t.common.noData}</div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-600">
                <th className="py-3 px-4 font-semibold">{t.history.category}</th>
                <th className="py-3 px-4 font-semibold">{t.history.action}</th>
                <th className="py-3 px-4 font-semibold">{t.history.account}</th>
                <th className="py-3 px-4 font-semibold">{t.history.details}</th>
                <th className="py-3 px-4 font-semibold text-right">{t.history.timestamp}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 text-xs">
              {filtered.map((row) => (
                <tr key={row.id} className="hover:bg-blue-50/40 transition-colors">
                  <td className="py-3 px-4">
                    <StatusIndicator
                      status={row.status}
                      label={t.history.categories[row.category] || row.category}
                    />
                  </td>
                  <td className="py-3 px-4 font-semibold text-slate-900">{row.action}</td>
                  <td className="py-3 px-4 text-slate-600">{row.accountLabel || 'System'}</td>
                  <td className="py-3 px-4 text-slate-600 max-w-md">{row.details}</td>
                  <td className="py-3 px-4 text-right font-mono text-slate-500 tabular-nums whitespace-nowrap">
                    {new Date(row.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
