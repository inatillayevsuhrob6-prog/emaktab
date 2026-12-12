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
          <h1 className="font-display text-2xl font-bold text-white tracking-tight">
            {t.history.title}
          </h1>
          <p className="text-sm text-slate-400 mt-1">{t.history.subtitle}</p>
        </div>

        {activities.length > 0 && (
          <button
            type="button"
            onClick={() => void onClearHistory()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0D121D] hover:bg-white/[0.06] border border-white/[0.08] text-xs font-medium text-slate-300 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-400" />
            <span>{t.history.clearHistory}</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0D121D] border border-white/[0.07] rounded-xl">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                category === cat
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {t.history.categories[cat]}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.common.searchPlaceholder}
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#0D121D] border border-white/[0.08] focus:border-blue-500 focus:outline-none text-xs text-slate-100 placeholder:text-slate-500"
          />
        </div>
      </div>

      {/* Audit Table */}
      <div className="rounded-2xl bg-[#0D121D] border border-white/[0.07] overflow-x-auto">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">{t.common.noData}</div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.07] text-xs text-slate-400">
                <th className="py-3 px-4 font-medium">{t.history.category}</th>
                <th className="py-3 px-4 font-medium">{t.history.action}</th>
                <th className="py-3 px-4 font-medium">{t.history.account}</th>
                <th className="py-3 px-4 font-medium">{t.history.details}</th>
                <th className="py-3 px-4 font-medium text-right">{t.history.timestamp}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-xs">
              {filtered.map((row) => (
                <tr key={row.id} className="hover:bg-white/[0.025] transition-colors">
                  <td className="py-3 px-4">
                    <StatusIndicator
                      status={row.status}
                      label={t.history.categories[row.category] || row.category}
                    />
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-200">{row.action}</td>
                  <td className="py-3 px-4 text-slate-400">{row.accountLabel || 'System'}</td>
                  <td className="py-3 px-4 text-slate-400 max-w-md">{row.details}</td>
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
