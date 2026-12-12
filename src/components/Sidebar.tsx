import React, { memo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAppStore } from '../store';
import { useShallow } from 'zustand/react/shallow';
import { Logo } from './Logo';
import { motion } from 'motion/react';
import { prefetchPage } from '../utils/prefetch';
import UserAvatar from './UserAvatar';
import { ROYAL_SPRING } from '../lib/motion';
import {
  CreditCard,
  User,
  Shield,
  ShieldCheck,
  ShieldAlert,
  BadgeCheck,
  LogOut,
  LayoutDashboard,
  Search,
  MessageSquare,
  Wallet,
  Sun,
  Moon,
  Users,
  Clock,
  MapPin,
  Award,
  Activity,
} from 'lucide-react';

import { AdminRolePreviewSwitcher } from './admin/AdminRolePreviewControls';
import {
  canUseAdminPreview,
  isAdminPreviewActive,
  resolveSafeAdminPreviewRole,
} from '../../shared/adminPreview';
import { getTutorVerificationStatus } from '../../shared/profileCompletion';

interface SidebarProps {
  onClose?: () => void;
}

const Sidebar = memo(({ onClose }: SidebarProps) => {
  const { currentUser, adminPreviewRole, adminPreviewTutorVerified, logout, theme, toggleTheme } = useAppStore(
    useShallow((s) => ({
      currentUser: s.currentUser,
      adminPreviewRole: s.adminPreviewRole,
      adminPreviewTutorVerified: s.adminPreviewTutorVerified,
      logout: s.logout,
      theme: s.theme,
      toggleTheme: s.toggleTheme,
    }))
  );
  const rawUnreadMessages = useAppStore((s) => {
    const uid = s.currentUser?.id;
    if (!uid) return 0;
    let count = 0;
    for (let i = 0; i < s.messages.length; i++) {
      const m = s.messages[i];
      if (m && m.receiverId === uid && !m.isRead) count++;
    }
    return count;
  });
  const navigate = useNavigate();
  const location = useLocation();

  if (!currentUser) return null;

  const safePreviewRole = resolveSafeAdminPreviewRole(currentUser, adminPreviewRole);
  const isPreview = isAdminPreviewActive(currentUser, safePreviewRole);
  const effectiveRole = isPreview
    ? safePreviewRole === 'tutor'
      ? 'tutor'
      : 'student'
    : currentUser.role;

  const totalUnreadMessages = isPreview ? 0 : rawUnreadMessages;

  const isAdmin = effectiveRole === 'admin';
  const isTutor = effectiveRole === 'tutor';
  const isStudent = effectiveRole === 'student';

  const tutorVerificationSummary =
    currentUser.role === 'tutor' && !(isPreview && safePreviewRole === 'tutor')
      ? getTutorVerificationStatus(currentUser)
      : null;

  const tutorVerified =
    isPreview && safePreviewRole === 'tutor'
      ? adminPreviewTutorVerified
      : currentUser.role === 'tutor'
      ? tutorVerificationSummary?.overall === 'approved'
      : Boolean(currentUser.isVerified);

  const verificationVisualState: 'verified' | 'pending' | 'rejected' | 'required' =
    isAdmin || tutorVerified
      ? 'verified'
      : tutorVerificationSummary?.overall === 'pending_review'
      ? 'pending'
      : tutorVerificationSummary?.overall === 'rejected' || tutorVerificationSummary?.overall === 'changes_required'
      ? 'rejected'
      : 'required';

  const navItems = [
    ...(isTutor ? [
      { id: 'my_session', label: 'My Session', icon: Clock, path: '/dashboard' },
      { id: 'find_students', label: 'Find Students', icon: Search, path: '/dashboard/find-students' },
      { id: 'balance', label: 'Pay', icon: CreditCard, path: '/dashboard/balance' },
      { id: 'transit_mode', label: 'Location Track', icon: MapPin, path: '/dashboard/transit' },
      { id: 'pro_profile', label: 'Pro Profile', icon: Award, path: '/dashboard/profile' },
    ] : []),
    ...(isStudent ? [
        { id: 'overview', label: 'Overview', icon: LayoutDashboard, path: '/dashboard' },
        { id: 'find', label: 'Find Tutor', icon: Search, path: '/dashboard/search' },
        { id: 'activity', label: 'Activity Log', icon: Activity, path: '/dashboard/activity' },
        { id: 'account', label: 'My Account', icon: Award, path: '/dashboard/profile' },
    ] : []),
    ...(isAdmin ? [
        { id: 'users', label: 'User Directory', icon: Users, path: '/dashboard' },
        { id: 'map', label: 'Geo Map Tracker', icon: MapPin, path: '/dashboard/map' },
        { id: 'verifications', label: 'Identity Protocol', icon: Shield, path: '/dashboard/verifications' },
        { id: 'payments', label: 'Inbound Revenue', icon: CreditCard, path: '/dashboard/payments' },
        { id: 'withdrawals', label: 'Tutor Payouts', icon: Wallet, path: '/dashboard/withdrawals' },
        { id: 'account', label: 'Admin Profile', icon: User, path: '/dashboard/account' },
    ] : []),
    { id: 'messages', label: 'Messages', icon: MessageSquare, path: '/messages', badge: totalUnreadMessages },
  ];

  const isActive = (path: string) => location.pathname === path;
  const activeLayoutPrefix = onClose ? 'sidebar-mobile' : 'sidebar-desktop';

  return (
    <aside
      className={`w-full flex flex-col transition-colors duration-200 ${
        onClose
          ? 'h-auto rounded-2xl liquid-glass-subcard p-3.5'
          : 'lg:w-[274px] lg:m-3.5 lg:h-[calc(100vh-1.75rem)] lg:sticky lg:top-3.5 rounded-2xl lg:rounded-[28px] liquid-glass-sidebar border p-4 lg:p-5 overflow-y-auto no-scrollbar'
      }`}
    >
      {/* Logo & Original Brand Wordmark (Montserrat / font-heading preserved) */}
      <div
        onClick={() => navigate('/')}
        className="hidden lg:flex items-center space-x-2.5 mb-4 cursor-pointer group w-fit"
      >
        <Logo className="w-9 h-9" />
        <span className="text-xl font-black font-heading text-[#0B132B] dark:text-white tracking-tight select-none transition-colors duration-200 group-hover:text-[#0D5BFF] dark:group-hover:text-blue-400">
          EduTrack
        </span>
      </div>

      {canUseAdminPreview(currentUser) && (
        <div className="mb-4">
          <AdminRolePreviewSwitcher compact align="left" />
        </div>
      )}

      {/* Design A — Plus Jakarta Sans Navigation */}
      <div className="mb-4 font-sidebar">
        <nav className="space-y-1.5">
          {navItems.map((item: any) => {
            const active = isActive(item.path);
            return (
              <button
                key={item.id}
                type="button"
                data-tour-id={`sidebar-${item.id}`}
                onClick={() => {
                  navigate(item.path);
                  onClose?.();
                }}
                onMouseEnter={() => {
                  if (item.path === '/messages') {
                    prefetchPage('Messages');
                  } else if (item.path.startsWith('/dashboard')) {
                    prefetchPage('DashboardRouter');
                    if (currentUser?.role === 'admin') prefetchPage('AdminDashboard');
                    else if (currentUser?.role === 'tutor') prefetchPage('TutorDashboard');
                    else if (currentUser?.role === 'student') prefetchPage('StudentDashboard');
                  }
                }}
                onFocus={() => {
                  if (item.path === '/messages') {
                    prefetchPage('Messages');
                  } else if (item.path.startsWith('/dashboard')) {
                    prefetchPage('DashboardRouter');
                    if (currentUser?.role === 'admin') prefetchPage('AdminDashboard');
                    else if (currentUser?.role === 'tutor') prefetchPage('TutorDashboard');
                    else if (currentUser?.role === 'student') prefetchPage('StudentDashboard');
                  }
                }}
                className={`w-full min-h-[42px] flex items-center gap-3 px-4 py-2.5 rounded-2xl transition-colors duration-150 active:scale-[0.985] group relative cursor-pointer z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5BFF]/60 ${
                  active
                    ? 'text-white font-bold'
                    : 'text-[#0B132B]/90 dark:text-slate-200 hover:bg-white/65 dark:hover:bg-white/[0.07] hover:text-[#0D5BFF] dark:hover:text-white font-semibold'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={`${activeLayoutPrefix}-active-bg`}
                    transition={ROYAL_SPRING}
                    className="absolute inset-0 rounded-2xl liquid-glass-active-nav -z-10"
                  />
                )}
                <item.icon
                  className={`w-[17px] h-[17px] shrink-0 transition-colors duration-150 ${
                    active
                      ? 'text-white'
                      : 'text-[#0B132B]/70 dark:text-slate-300 group-hover:text-[#0D5BFF] dark:group-hover:text-blue-300'
                  }`}
                />
                <span className="font-sidebar font-bold text-[13.5px] uppercase tracking-[0.04em] flex-1 text-left truncate">
                  {item.label}
                </span>
                {item.badge > 0 && (
                  <span className="bg-[#E51275] text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-xs tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Controls Stack */}
      <div className="mt-auto pt-2 space-y-3 font-sidebar">
        {/* Theme Mode Pill Switcher */}
        <div className="p-1 liquid-glass-subcard rounded-full flex items-center relative">
          <button
            type="button"
            onClick={() => theme === 'dark' && toggleTheme()}
            className={`relative flex-1 flex items-center justify-center gap-1.5 py-2 rounded-full transition-colors duration-150 cursor-pointer z-10 ${
              theme === 'light'
                ? 'text-[#0B132B] font-bold'
                : 'text-slate-400 hover:text-white font-semibold'
            }`}
            title="Light Mode"
          >
            {theme === 'light' && (
              <motion.span
                layoutId={`${activeLayoutPrefix}-theme-pill`}
                transition={ROYAL_SPRING}
                className="absolute inset-0 rounded-full bg-white/95 shadow-[0_2px_8px_rgba(15,23,42,0.08)] border border-white -z-10"
              />
            )}
            <Sun className={`w-3.5 h-3.5 ${theme === 'light' ? 'text-amber-500' : 'text-slate-400'}`} />
            <span className="text-[11px] uppercase tracking-[0.06em]">Light</span>
          </button>
          <button
            type="button"
            onClick={() => theme === 'light' && toggleTheme()}
            className={`relative flex-1 flex items-center justify-center gap-1.5 py-2 rounded-full transition-colors duration-150 cursor-pointer z-10 ${
              theme === 'dark'
                ? 'text-white font-bold'
                : 'text-slate-600 hover:text-[#0B132B] font-semibold'
            }`}
            title="Dark Mode"
          >
            {theme === 'dark' && (
              <motion.span
                layoutId={`${activeLayoutPrefix}-theme-pill`}
                transition={ROYAL_SPRING}
                className="absolute inset-0 rounded-full bg-[#162752] shadow-[0_2px_10px_rgba(2,6,23,0.45)] border border-blue-400/25 -z-10"
              />
            )}
            <Moon className={`w-3.5 h-3.5 ${theme === 'dark' ? 'text-blue-300' : 'text-slate-600'}`} />
            <span className="text-[11px] uppercase tracking-[0.06em]">Dark</span>
          </button>
        </div>

        {/* Verification Status Glass Card - Tutors & Admins */}
        {effectiveRole !== 'student' && (
          <div
            className={`px-3.5 py-3 rounded-2xl border backdrop-blur-md transition-colors duration-200 ${
              verificationVisualState === 'verified'
                ? 'bg-gradient-to-br from-emerald-50/90 via-teal-50/75 to-emerald-100/65 dark:from-emerald-950/50 dark:via-emerald-900/35 dark:to-teal-950/45 border-emerald-200/85 dark:border-emerald-500/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.88),0_6px_18px_-8px_rgba(16,185,129,0.18)]'
                : verificationVisualState === 'pending'
                ? 'bg-gradient-to-br from-amber-50/90 via-amber-50/75 to-orange-100/60 dark:from-amber-950/50 dark:via-amber-900/30 dark:to-orange-950/40 border-amber-200/85 dark:border-amber-500/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.82),0_6px_18px_-8px_rgba(245,158,11,0.18)]'
                : 'bg-gradient-to-br from-rose-50/90 via-rose-50/75 to-pink-100/60 dark:from-rose-950/50 dark:via-rose-900/30 dark:to-rose-950/40 border-rose-200/85 dark:border-rose-500/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.82),0_6px_18px_-8px_rgba(244,63,94,0.18)]'
            }`}
          >
            <div className="flex items-center gap-3">
              {verificationVisualState === 'verified' ? (
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : verificationVisualState === 'pending' ? (
                <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
              ) : (
                <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
              )}

              <div className="min-w-0 flex-1">
                <div
                  className={`text-[10px] font-bold uppercase tracking-[0.05em] leading-tight ${
                    verificationVisualState === 'verified'
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : verificationVisualState === 'pending'
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-rose-700 dark:text-rose-300'
                  }`}
                >
                  Verification Status
                </div>
                <div className="text-[13.5px] font-bold text-[#0B132B] dark:text-white leading-snug truncate">
                  {verificationVisualState === 'verified'
                    ? 'Verified Account'
                    : verificationVisualState === 'pending'
                    ? 'Pending Review'
                    : verificationVisualState === 'rejected'
                    ? 'Action Needed'
                    : 'Verification Required'}
                </div>
              </div>

              <span
                className={`w-7 h-7 rounded-full border flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.55)] ${
                  verificationVisualState === 'verified'
                    ? 'bg-emerald-200/75 dark:bg-emerald-500/20 border-emerald-400/55 dark:border-emerald-400/40 text-emerald-600 dark:text-emerald-300'
                    : verificationVisualState === 'pending'
                    ? 'bg-amber-200/75 dark:bg-amber-500/20 border-amber-400/55 dark:border-amber-400/40 text-amber-600 dark:text-amber-300'
                    : 'bg-rose-200/75 dark:bg-rose-500/20 border-rose-400/55 dark:border-rose-400/40 text-rose-600 dark:text-rose-300'
                }`}
              >
                {verificationVisualState === 'verified' ? (
                  <BadgeCheck className="w-4 h-4" />
                ) : verificationVisualState === 'pending' ? (
                  <Clock className="w-3.5 h-3.5" />
                ) : (
                  <ShieldAlert className="w-3.5 h-3.5" />
                )}
              </span>
            </div>
          </div>
        )}

        {/* User Info & Logout Card */}
        <div className="flex items-center justify-between p-2.5 liquid-glass-subcard rounded-2xl transition-colors duration-200">
          <div className="flex items-center gap-2.5 min-w-0 flex-1 pr-2">
            <UserAvatar
              src={currentUser.profileImage}
              name={currentUser.name}
              className="w-10 h-10 rounded-full border border-white/85 dark:border-slate-700/75 shadow-xs"
              fallbackClassName="bg-slate-200/85 dark:bg-slate-800 text-[#0B132B] dark:text-blue-200"
              textClassName="text-xs font-extrabold"
            />
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] font-bold uppercase tracking-[0.02em] text-[#0B132B] dark:text-white truncate leading-snug transition-colors">
                {currentUser.name}
              </div>
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-[0.05em] transition-colors leading-none mt-0.5">
                {currentUser.role === 'tutor'
                  ? 'Teacher'
                  : currentUser.role === 'admin'
                  ? 'Admin'
                  : currentUser.accountType === 'guardian'
                  ? 'Guardian'
                  : 'Student'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              logout();
              onClose?.();
            }}
            className="w-9 h-9 flex items-center justify-center bg-rose-50/90 dark:bg-rose-950/45 text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-900/55 hover:text-rose-600 dark:hover:text-rose-300 rounded-xl border border-rose-200/70 dark:border-rose-900/45 transition-all duration-200 group flex-shrink-0 cursor-pointer active:scale-95"
            title="Logout"
            aria-label="Logout"
          >
            <LogOut className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
          </button>
        </div>
      </div>
    </aside>
  );
});

export default Sidebar;
