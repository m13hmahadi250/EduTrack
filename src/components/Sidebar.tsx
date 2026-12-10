import React, { memo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAppStore } from '../store';
import { Logo } from './Logo';
import { motion } from 'motion/react';
import { prefetchPage } from '../utils/prefetch';
import UserAvatar from './UserAvatar';
import { ROYAL_SPRING } from '../lib/motion';
import { 
  CreditCard, 
  User, 
  Shield, 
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
  Activity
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
  const { currentUser, adminPreviewRole, adminPreviewTutorVerified, messages, logout, theme, toggleTheme } = useAppStore();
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

  const totalUnreadMessages = isPreview
    ? 0
    : messages.filter(m => m.receiverId === currentUser.id && !m.isRead).length;

  const isAdmin = effectiveRole === 'admin';
  const isTutor = effectiveRole === 'tutor';
  const isStudent = effectiveRole === 'student';
  const tutorVerified =
    isPreview && safePreviewRole === 'tutor'
      ? adminPreviewTutorVerified
      : currentUser.role === 'tutor'
      ? getTutorVerificationStatus(currentUser).overall === 'approved'
      : Boolean(currentUser.isVerified);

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
    <div className="w-full lg:w-72 h-auto min-h-full lg:h-screen bg-white/85 dark:bg-[#0E1730]/90 backdrop-blur-xl lg:border-r border-blue-100/80 dark:border-blue-900/35 shadow-[8px_0_30px_-22px_rgba(13,91,255,0.16)] dark:shadow-[8px_0_32px_-20px_rgba(2,6,23,0.75)] flex flex-col p-4 lg:p-5 lg:sticky lg:top-0 transition-colors duration-200">
      {/* Logo */}
      <div 
        onClick={() => navigate('/')}
        className="hidden lg:flex items-center space-x-2.5 mb-5 cursor-pointer group w-fit"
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

      {/* Nav Section */}
      <div className="mb-5">
        <nav className="space-y-1.5">
          {navItems.map((item: any) => {
            const active = isActive(item.path);
            return (
              <button
                key={item.id}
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
                className={`w-full flex items-center space-x-3 px-4 py-3 rounded-xl transition-colors duration-150 active:scale-[0.985] group relative cursor-pointer z-10 ${
                  active 
                    ? 'text-white font-bold' 
                    : 'text-slate-600 dark:text-slate-300 hover:bg-blue-50/75 dark:hover:bg-blue-950/40 hover:text-[#0B132B] dark:hover:text-white font-semibold'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={`${activeLayoutPrefix}-active-bg`}
                    transition={ROYAL_SPRING}
                    className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#0B132B] to-[#162652] dark:from-[#0D5BFF] dark:to-[#2563EB] shadow-[0_10px_24px_-10px_rgba(13,91,255,0.45)] -z-10"
                  />
                )}
                <item.icon className={`w-4 h-4 shrink-0 transition-colors duration-150 ${active ? 'text-white' : 'text-slate-500 dark:text-slate-400 group-hover:text-[#0D5BFF] dark:group-hover:text-blue-300'}`} />
                <span className="text-[13px] font-extrabold uppercase tracking-wider flex-1 text-left truncate">{item.label}</span>
                {item.badge > 0 && (
                  <span className="bg-[#E51275] text-white text-[10px] font-black px-2 py-0.5 rounded-full shadow-xs">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Theme Mode Toggle Row with Smooth Sliding Indicator */}
      <div className="mb-4 p-1 bg-blue-50/70 dark:bg-[#0B132B]/75 rounded-xl flex items-center border border-blue-100/80 dark:border-blue-900/40 relative">
        <button
          type="button"
          onClick={() => theme === 'dark' && toggleTheme()}
          className={`relative flex-1 flex items-center justify-center space-x-1.5 py-2 rounded-lg transition-colors duration-150 cursor-pointer z-10 ${
            theme === 'light'
              ? 'text-[#0B132B] font-black'
              : 'text-slate-500 hover:text-slate-200 font-semibold'
          }`}
          title="Light Mode"
        >
          {theme === 'light' && (
            <motion.span
              layoutId={`${activeLayoutPrefix}-theme-pill`}
              transition={ROYAL_SPRING}
              className="absolute inset-0 rounded-lg bg-white shadow-xs border border-blue-100/80 -z-10"
            />
          )}
          <Sun className={`w-3.5 h-3.5 ${theme === 'light' ? 'text-amber-500' : ''}`} />
          <span className="text-[11px] uppercase tracking-wider font-heading">Light</span>
        </button>
        <button
          type="button"
          onClick={() => theme === 'light' && toggleTheme()}
          className={`relative flex-1 flex items-center justify-center space-x-1.5 py-2 rounded-lg transition-colors duration-150 cursor-pointer z-10 ${
            theme === 'dark'
              ? 'text-white font-black'
              : 'text-slate-600 hover:text-[#0B132B] font-semibold'
          }`}
          title="Dark Mode"
        >
          {theme === 'dark' && (
            <motion.span
              layoutId={`${activeLayoutPrefix}-theme-pill`}
              transition={ROYAL_SPRING}
              className="absolute inset-0 rounded-lg bg-[#162240] shadow-xs border border-blue-400/25 -z-10"
            />
          )}
          <Moon className={`w-3.5 h-3.5 ${theme === 'dark' ? 'text-blue-300' : ''}`} />
          <span className="text-[11px] uppercase tracking-wider font-heading">Dark</span>
        </button>
      </div>

      {/* Profile Status Card - Only for tutors/admins */}
      {effectiveRole !== 'student' && (
        <div className={`mb-4 p-3 rounded-xl border transition-colors duration-200 ${
          tutorVerified
            ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200/70 dark:border-emerald-800/35' 
            : 'bg-rose-50/60 dark:bg-rose-950/20 border-rose-200/70 dark:border-rose-800/35'
        }`}>
          <div className="flex justify-between items-center mb-0.5">
            <span className={`text-[11px] font-black uppercase tracking-wider ${
              tutorVerified ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'
            }`}>Profile Status</span>
            <Shield className={`w-3.5 h-3.5 ${
              tutorVerified ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`} />
          </div>
          <div className={`text-xs font-extrabold ${
            tutorVerified ? 'text-emerald-950 dark:text-emerald-200' : 'text-rose-950 dark:text-rose-200'
          }`}>
            {tutorVerified ? 'Verified Account' : 'Verification Required'}
          </div>
        </div>
      )}

      {/* User Info & Logout Card */}
      <div className="flex items-center justify-between p-3.5 bg-blue-50/55 dark:bg-[#0B132B]/70 rounded-2xl border border-blue-100/80 dark:border-blue-900/40 transition-colors duration-200">
        <div className="flex items-center space-x-3 min-w-0 flex-1 pr-2">
          <UserAvatar
            src={currentUser.profileImage}
            name={currentUser.name}
            className="w-10 h-10 rounded-xl border border-emerald-200/70 dark:border-emerald-800/40"
            fallbackClassName="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
            textClassName="text-sm font-black"
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-[#0B132B] dark:text-white break-words leading-snug transition-colors">{currentUser.name}</div>
            <div className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider transition-colors leading-none mt-1">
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
          className="p-2.5 bg-rose-50 dark:bg-rose-950/30 text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-900/40 hover:text-rose-600 dark:hover:text-rose-300 rounded-xl border border-rose-200/60 dark:border-rose-900/40 transition-all duration-200 group flex-shrink-0 cursor-pointer active:scale-95"
          title="Logout"
          aria-label="Logout"
        >
          <LogOut className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
        </button>
      </div>
    </div>
  );
});

export default Sidebar;
