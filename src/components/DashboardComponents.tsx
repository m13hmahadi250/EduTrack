import React, { memo } from 'react';
import { LucideIcon } from 'lucide-react';

export const MetricCard = memo(({
  label,
  value,
  color = 'text-[#0D5BFF]',
  icon: Icon,
}: {
  label: string;
  value: string;
  color?: string;
  icon?: LucideIcon;
}) => {
  return (
    <div className="royal-surface rounded-2xl p-5 sm:p-6 transition-all duration-200 hover:border-blue-300/80 dark:hover:border-blue-500/35">
      <div className="flex justify-between items-center gap-3 mb-3">
        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
          {label}
        </p>
        {Icon && (
          <div className="w-9 h-9 rounded-xl bg-slate-50/90 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 flex items-center justify-center shrink-0">
            <Icon className={`w-4 h-4 ${color}`} />
          </div>
        )}
      </div>
      <div className={`text-2xl sm:text-3xl font-extrabold font-heading ${color} tracking-tight tabular-nums`}>
        {value}
      </div>
    </div>
  );
});

export const FilterGroup = memo(({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) => {
  return (
    <div className="space-y-2.5">
      <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-200 uppercase tracking-wider">
        {label}
      </h4>
      {children}
    </div>
  );
});

export const DashboardInput = memo(({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  type?: string;
}) => {
  return (
    <div className="space-y-1.5 flex-grow">
      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
        {label}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required
        className="edutrack-field w-full min-h-[44px] rounded-xl px-4 py-2.5 text-sm font-medium"
      />
    </div>
  );
});
