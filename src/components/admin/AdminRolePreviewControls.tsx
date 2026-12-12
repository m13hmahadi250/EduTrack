import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronDown,
  Eye,
  GraduationCap,
  Shield,
  ShieldCheck,
  ShieldOff,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store';
import { useShallow } from 'zustand/react/shallow';
import {
  AdminPreviewRole,
  canUseAdminPreview,
  getAdminPreviewLabel,
  isAdminPreviewActive,
} from '../../../shared/adminPreview';

interface SwitcherOption {
  role: AdminPreviewRole;
  label: string;
  shortLabel: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PREVIEW_OPTIONS: SwitcherOption[] = [
  {
    role: 'none',
    label: 'Admin Dashboard',
    shortLabel: 'Admin Dashboard',
    description: 'Return to live administrative control panel',
    icon: Shield,
  },
  {
    role: 'student',
    label: 'Preview Student Panel',
    shortLabel: 'Student Panel',
    description: 'Inspect student dashboard & verified tutor search',
    icon: GraduationCap,
  },
  {
    role: 'guardian',
    label: 'Preview Guardian Panel',
    shortLabel: 'Guardian Panel',
    description: 'Inspect parent/guardian multi-child workspace',
    icon: Users,
  },
  {
    role: 'tutor',
    label: 'Preview Tutor Panel',
    shortLabel: 'Tutor Panel',
    description: 'Inspect tutor verification, circulars & tools',
    icon: UserCheck,
  },
];

interface AdminRolePreviewSwitcherProps {
  compact?: boolean;
  align?: 'left' | 'right';
}

export const AdminRolePreviewSwitcher: React.FC<AdminRolePreviewSwitcherProps> = ({
  compact = false,
  align = 'right',
}) => {
  const { currentUser, adminPreviewRole, setAdminPreviewRole } = useAppStore(
    useShallow((s) => ({
      currentUser: s.currentUser,
      adminPreviewRole: s.adminPreviewRole,
      setAdminPreviewRole: s.setAdminPreviewRole,
    }))
  );
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  if (!canUseAdminPreview(currentUser)) return null;

  const activeOption =
    PREVIEW_OPTIONS.find((item) => item.role === adminPreviewRole) || PREVIEW_OPTIONS[0];
  const isPreview = isAdminPreviewActive(currentUser, adminPreviewRole);

  const handleSelect = (role: AdminPreviewRole) => {
    setAdminPreviewRole(role);
    setOpen(false);
    navigate('/dashboard');
  };

  return (
    <div ref={menuRef} className="relative font-sidebar">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        data-testid="admin-role-preview-switcher"
        aria-expanded={open}
        aria-haspopup="listbox"
        className={`inline-flex items-center justify-between gap-2 transition-all cursor-pointer ${
          compact
            ? 'w-full px-4 py-2.5 rounded-full text-[13px] font-semibold'
            : 'px-3.5 py-2 rounded-full text-xs font-bold'
        } ${
          isPreview
            ? 'liquid-glass-active-nav text-white border border-blue-400/35'
            : 'liquid-glass-subcard text-[#0B132B] dark:text-slate-100 hover:border-blue-300/80 dark:hover:border-blue-400/45'
        }`}
      >
        <span className="inline-flex items-center gap-2.5 min-w-0 truncate">
          <Eye className={`w-4 h-4 shrink-0 ${isPreview ? 'text-white' : 'text-[#0B132B]/75 dark:text-slate-300'}`} />
          <span className="truncate">
            {isPreview ? `Preview: ${activeOption.shortLabel}` : 'Role Preview'}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
            isPreview ? 'text-white/90' : 'text-slate-600 dark:text-slate-300'
          } ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className={`liquid-glass-popover absolute z-50 mt-2 w-64 rounded-2xl border p-1.5 ${
            align === 'left' ? 'left-0' : 'right-0'
          }`}
        >
          <div className="px-2.5 py-1.5 border-b border-slate-900/10 dark:border-white/10 mb-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Admin Role Preview (Read-Only)
            </p>
          </div>
          {PREVIEW_OPTIONS.map((option) => {
            const Icon = option.icon;
            const selected = option.role === adminPreviewRole;
            return (
              <button
                key={option.role}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => handleSelect(option.role)}
                className={`w-full flex items-start gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                  selected
                    ? 'bg-blue-500/12 dark:bg-blue-500/20 text-[#0D5BFF] dark:text-blue-300'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-blue-500/8 dark:hover:bg-white/[0.06]'
                }`}
              >
                <span
                  className={`mt-0.5 p-1.5 rounded-lg shrink-0 ${
                    selected
                      ? 'bg-[#0D5BFF] text-white'
                      : 'bg-slate-900/5 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-bold leading-snug">{option.label}</span>
                  <span className="block text-[11px] text-slate-600 dark:text-slate-400 leading-tight mt-0.5">
                    {option.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const AdminPreviewBanner: React.FC = () => {
  const {
    currentUser,
    adminPreviewRole,
    adminPreviewTutorVerified,
    adminPreviewNotice,
    setAdminPreviewRole,
    setAdminPreviewTutorVerified,
    exitAdminPreview,
    clearAdminPreviewNotice,
  } = useAppStore(
    useShallow((s) => ({
      currentUser: s.currentUser,
      adminPreviewRole: s.adminPreviewRole,
      adminPreviewTutorVerified: s.adminPreviewTutorVerified,
      adminPreviewNotice: s.adminPreviewNotice,
      setAdminPreviewRole: s.setAdminPreviewRole,
      setAdminPreviewTutorVerified: s.setAdminPreviewTutorVerified,
      exitAdminPreview: s.exitAdminPreview,
      clearAdminPreviewNotice: s.clearAdminPreviewNotice,
    }))
  );
  const navigate = useNavigate();

  useEffect(() => {
    if (!adminPreviewNotice) return;
    const timer = window.setTimeout(() => {
      clearAdminPreviewNotice();
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [adminPreviewNotice, clearAdminPreviewNotice]);

  if (!isAdminPreviewActive(currentUser, adminPreviewRole)) {
    return null;
  }

  const label = getAdminPreviewLabel(adminPreviewRole);

  const handleExit = () => {
    exitAdminPreview();
    navigate('/dashboard');
  };

  return (
    <div
      data-testid="admin-preview-banner"
      className="mb-4 rounded-2xl border border-indigo-200/90 dark:border-indigo-700/70 bg-gradient-to-r from-indigo-950 via-slate-900 to-indigo-950 text-white shadow-lg shadow-indigo-950/15 px-3.5 py-2.5 sm:px-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-500/25 border border-indigo-400/35 text-[11px] font-bold uppercase tracking-wider text-indigo-100 shrink-0">
            <Eye className="w-3.5 h-3.5" />
            Admin Preview
          </span>
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold text-white truncate">
              Viewing {label} (Read-Only)
            </p>
            <p className="text-[11px] text-indigo-200/85 truncate">
              Your real Admin session remains active. Mutations & transactions are safely blocked.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {adminPreviewRole === 'tutor' && (
            <div className="inline-flex items-center rounded-xl bg-white/10 border border-white/15 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setAdminPreviewTutorVerified(true)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition-colors ${
                  adminPreviewTutorVerified
                    ? 'bg-emerald-500 text-white shadow-xs'
                    : 'text-indigo-100 hover:bg-white/10'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Verified
              </button>
              <button
                type="button"
                onClick={() => setAdminPreviewTutorVerified(false)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition-colors ${
                  !adminPreviewTutorVerified
                    ? 'bg-amber-500 text-slate-950 shadow-xs'
                    : 'text-indigo-100 hover:bg-white/10'
                }`}
              >
                <ShieldOff className="w-3.5 h-3.5" />
                Unverified
              </button>
            </div>
          )}

          <div className="hidden md:flex items-center rounded-xl bg-white/10 border border-white/15 p-0.5 text-[11px] font-bold">
            {(['student', 'guardian', 'tutor'] as const).map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => {
                  setAdminPreviewRole(role);
                  navigate('/dashboard');
                }}
                className={`px-2.5 py-1 rounded-lg capitalize transition-colors ${
                  adminPreviewRole === role
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-indigo-100 hover:bg-white/10'
                }`}
              >
                {role}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExit}
            data-testid="exit-admin-preview-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-slate-900 hover:bg-indigo-50 text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return to Admin Dashboard
          </button>
        </div>
      </div>

      {adminPreviewNotice && (
        <div
          role="status"
          data-testid="admin-preview-notice"
          className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-amber-500/20 border border-amber-300/40 px-3 py-2 text-xs font-medium text-amber-100"
        >
          <span>{adminPreviewNotice}</span>
          <button
            type="button"
            onClick={clearAdminPreviewNotice}
            className="p-0.5 rounded-md hover:bg-white/10 text-amber-100"
            aria-label="Dismiss preview notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
