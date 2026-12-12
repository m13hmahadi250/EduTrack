import React from 'react';
import { Check, X, ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  evaluatePasswordStrength,
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
  PasswordUserContext,
} from '../../shared/passwordPolicy';

interface PasswordStrengthMeterProps {
  password: string;
  userContext?: PasswordUserContext;
  compact?: boolean;
}

export default function PasswordStrengthMeter({
  password,
  userContext,
  compact = false,
}: PasswordStrengthMeterProps) {
  const result = evaluatePasswordStrength(password, userContext);
  const rawLength = password ? password.length : 0;

  const barColors: Record<string, string> = {
    empty: 'bg-slate-200 dark:bg-slate-700',
    too_short: 'bg-rose-500',
    too_long: 'bg-rose-500',
    compromised: 'bg-rose-600',
    weak: 'bg-orange-500',
    fair: 'bg-amber-500',
    strong: 'bg-blue-600',
    very_strong: 'bg-emerald-500',
  };

  const textColors: Record<string, string> = {
    empty: 'text-slate-500 dark:text-slate-400',
    too_short: 'text-rose-600 dark:text-rose-400',
    too_long: 'text-rose-600 dark:text-rose-400',
    compromised: 'text-rose-600 dark:text-rose-400',
    weak: 'text-orange-600 dark:text-orange-400',
    fair: 'text-amber-600 dark:text-amber-400',
    strong: 'text-blue-600 dark:text-blue-400',
    very_strong: 'text-emerald-600 dark:text-emerald-400',
  };

  const activeColor = barColors[result.tier] || 'bg-slate-300';
  const activeTextColor = textColors[result.tier] || 'text-slate-500';
  const activeSegments = result.score; // 0..4

  return (
    <div className="pt-2 space-y-2.5" aria-live="polite">
      {/* Header Row: Strength label + character counter */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          {result.valid ? (
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          ) : rawLength > 0 ? (
            <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          ) : null}
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Password Strength:
          </span>
          <span className={`text-[11px] font-black uppercase tracking-wider transition-colors ${activeTextColor}`}>
            {result.label}
          </span>
          {result.isPassphrase && result.valid && (
            <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[10px] font-bold text-[#0D5BFF] dark:text-blue-300">
              Passphrase
            </span>
          )}
        </div>

        <span
          className={`text-[11px] font-bold tabular-nums ${
            rawLength === 0
              ? 'text-slate-500 dark:text-slate-400'
              : rawLength >= MIN_PASSWORD_LENGTH && rawLength <= MAX_PASSWORD_LENGTH
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
          }`}
        >
          {rawLength} / {MIN_PASSWORD_LENGTH}+ chars
        </span>
      </div>

      {/* 4-segment indicator */}
      <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden p-0.5 border border-slate-200/70 dark:border-slate-700/70 flex gap-1">
        {[1, 2, 3, 4].map((seg) => (
          <div
            key={seg}
            className={`h-full flex-1 rounded-full transition-all duration-300 ${
              activeSegments >= seg ? activeColor : 'bg-slate-200/80 dark:bg-slate-700/60'
            }`}
          />
        ))}
      </div>

      {/* Direct feedback when blocked or weak */}
      {rawLength > 0 && !result.valid && result.error && (
        <p className="text-xs font-semibold text-rose-600 dark:text-rose-400 leading-snug">
          {result.error}
        </p>
      )}

      {/* Checklist Chips */}
      {!compact && (
        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-1.5 pt-0.5">
          <div
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-all ${
              result.checks.lengthInRange
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-400'
            }`}
          >
            {result.checks.lengthInRange ? (
              <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            ) : (
              <X className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            )}
            <span>At least {MIN_PASSWORD_LENGTH} characters</span>
          </div>

          <div
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-all ${
              result.checks.notCommonOrPredictable && rawLength > 0
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
                : rawLength > 0 && !result.checks.notCommonOrPredictable
                  ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300'
                  : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-400'
            }`}
          >
            {result.checks.notCommonOrPredictable && rawLength > 0 ? (
              <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            ) : (
              <X className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            )}
            <span>Not common / predictable</span>
          </div>

          <div
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-all ${
              result.checks.hasUpper && result.checks.hasLower
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-400'
            }`}
          >
            {result.checks.hasUpper && result.checks.hasLower ? (
              <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            ) : (
              <X className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            )}
            <span>Upper &amp; lower letters</span>
          </div>

          <div
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-all ${
              result.checks.hasDigit || result.checks.hasSpecial || result.isPassphrase
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-400'
            }`}
          >
            {result.checks.hasDigit || result.checks.hasSpecial || result.isPassphrase ? (
              <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            ) : (
              <X className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            )}
            <span>Number, symbol, or passphrase</span>
          </div>
        </div>
      )}
    </div>
  );
}
