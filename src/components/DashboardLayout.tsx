import React, { useState, useMemo, useEffect, memo } from 'react';
import Sidebar from './Sidebar';
import NotificationCenter from './NotificationCenter';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAppStore } from '../store';
import { Logo } from './Logo';
import AmbientBackground from './AmbientBackground';
import SEOHead from './SEOHead';
import ThemeToggleButton from './ThemeToggleButton';
import { motion, AnimatePresence } from 'motion/react';
import { ROYAL_EASE, ROYAL_SPRING } from '../lib/motion';
import { 
  Calendar, 
  CreditCard, 
  User, 
  Shield, 
  LayoutDashboard,
  Search,
  MessageSquare,
  Menu,
  X,
  Users,
  Wallet
} from 'lucide-react';
import { useBackHandler, useVirtualKeyboardOpen } from '../utils/mobileWebView';
import { AdminPreviewBanner } from './admin/AdminRolePreviewControls';
import {
  isAdminPreviewActive,
  resolveSafeAdminPreviewRole,
} from '../../shared/adminPreview';

const DashboardLayout = memo(function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { currentUser, adminPreviewRole, theme, toggleTheme, messages } = useAppStore();
  const navigate = useNavigate();
  const location = useLocation();

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const isKeyboardOpen = useVirtualKeyboardOpen();
  useBackHandler(isMobileMenuOpen, () => setIsMobileMenuOpen(false), 'dashboard-drawer');

  useEffect(() => {
    const handleTourDrawer = (event: Event) => {
      const custom = event as CustomEvent<{ open?: boolean }>;
      if (typeof custom.detail?.open === 'boolean') {
        setIsMobileMenuOpen(custom.detail.open);
      }
    };
    window.addEventListener('edutrack-tour-drawer', handleTourDrawer);
    return () => window.removeEventListener('edutrack-tour-drawer', handleTourDrawer);
  }, []);

  const safePreviewRole = resolveSafeAdminPreviewRole(currentUser, adminPreviewRole);
  const isPreview = isAdminPreviewActive(currentUser, safePreviewRole);
  const effectiveNavRole = isPreview
    ? safePreviewRole === 'tutor'
      ? 'tutor'
      : 'student'
    : currentUser?.role;

  const isTutor = effectiveNavRole === 'tutor';
  const isStudent = effectiveNavRole === 'student';
  const isAdmin = effectiveNavRole === 'admin';
  const currentUserId = currentUser?.id || '';

  const totalUnreadMessages = useMemo(
    () =>
      !isPreview && currentUserId && Array.isArray(messages)
        ? messages.filter((m) => m && m.receiverId === currentUserId && !m.isRead).length
        : 0,
    [messages, currentUserId, isPreview]
  );

  const navItems = useMemo(() => [
    ...(isTutor ? [
      { label: 'Session', icon: Calendar, path: '/dashboard' },
      { label: 'Students', icon: Users, path: '/dashboard/find-students' },
      { label: 'Chat', icon: MessageSquare, path: '/messages', badge: totalUnreadMessages },
      { label: 'Profile', icon: User, path: '/dashboard/profile' },
    ] : []),
    ...(isStudent ? [
      { label: 'Dashboard', icon: LayoutDashboard, path: '/dashboard' },
      { label: 'Tutors', icon: Search, path: '/dashboard/search' },
      { label: 'Chat', icon: MessageSquare, path: '/messages', badge: totalUnreadMessages },
      { label: 'Profile', icon: User, path: '/dashboard/profile' },
    ] : []),
    ...(isAdmin ? [
      { label: 'Shield', icon: Shield, path: '/dashboard' },
      { label: 'Payouts', icon: Wallet, path: '/dashboard/withdrawals' },
      { label: 'Chat', icon: MessageSquare, path: '/messages', badge: totalUnreadMessages },
      { label: 'Revenue', icon: CreditCard, path: '/dashboard/payments' },
    ] : []),
  ], [isTutor, isStudent, isAdmin, totalUnreadMessages]);

  if (!currentUser) return null;

  const isActive = (path: string) => location.pathname === path;

  return (
    <div className="relative flex min-h-screen bg-transparent flex-col lg:flex-row select-none sm:select-auto">
      <SEOHead
        title={`${currentUser.role === 'admin' ? 'Admin' : currentUser.role === 'tutor' ? 'Tutor' : currentUser.accountType === 'guardian' ? 'Guardian' : 'Student'} Dashboard | EduTrack Bangladesh`}
        description="Private dashboard workspace on EduTrack Bangladesh."
        noindex
      />
      <AmbientBackground variant="dashboard" />

      {/* Desktop Sidebar */}
      <div className="hidden lg:block relative z-20 shrink-0">
        <Sidebar />
      </div>

      {/* Native Mobile App Header Bar */}
      <div
        data-dashboard-mobile-header="true"
        className="lg:hidden bg-white/85 dark:bg-[#0B132B]/88 backdrop-blur-xl border-b border-blue-100/80 dark:border-blue-900/35 px-4 py-2.5 sticky top-0 z-40 flex items-center justify-between shadow-[0_6px_24px_-16px_rgba(13,91,255,0.22)] pt-safe"
      >
        <div 
          onClick={() => navigate('/')}
          className="flex items-center space-x-2.5 cursor-pointer group active:scale-95 transition-transform duration-150"
        >
          <Logo className="w-8 h-8" />
          <div className="flex flex-col">
            <span className="text-base font-black font-heading text-[#0B132B] dark:text-white leading-tight">
              EduTrack
            </span>
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider -mt-0.5">
              {isPreview ? `Preview: ${safePreviewRole}` : `${currentUser.role} App`}
            </span>
          </div>
        </div>

        {/* Right Header Mobile Quick Controls */}
        <div className="flex items-center space-x-1.5">
          {/* Animated Theme Toggle */}
          <ThemeToggleButton
            theme={theme}
            onToggle={toggleTheme}
            size="sm"
            className="min-w-[44px] min-h-[44px]"
          />

          {/* Quick Chat Shortcut with Badge */}
          <button
            type="button"
            onClick={() => navigate('/messages')}
            className="relative min-w-[44px] min-h-[44px] p-2.5 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-[#162240] active:scale-95 transition-all duration-150 flex items-center justify-center cursor-pointer"
            aria-label="Messages"
          >
            <MessageSquare className="w-5 h-5" />
            {totalUnreadMessages > 0 && (
              <span className="absolute top-2 right-2 w-2.5 h-2.5 bg-[#E51275] rounded-full border-2 border-white dark:border-[#111A2E]" />
            )}
          </button>

          {/* Mobile Menu Drawer Toggle Button */}
          <button 
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)} 
            className="min-w-[44px] min-h-[44px] p-2.5 text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-[#162240] rounded-xl active:scale-95 transition-all duration-150 flex items-center justify-center cursor-pointer"
            aria-label="Open App Menu"
          >
            {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {/* Mobile Bottom Sheet / Drawer */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: ROYAL_EASE }}
            className="lg:hidden fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-md flex flex-col justify-end" 
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <motion.div 
              data-dashboard-mobile-drawer="true"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.26, ease: ROYAL_EASE }}
              className="w-full max-h-[85dvh] pb-safe bg-white/95 dark:bg-[#111A2E]/95 backdrop-blur-xl rounded-t-3xl shadow-2xl overflow-hidden flex flex-col border-t border-blue-100/80 dark:border-blue-900/40" 
              onClick={e => e.stopPropagation()}
            >
               {/* Mobile Sheet Drag Handle */}
               <div className="pt-3 pb-1 flex justify-center items-center">
                 <div className="w-12 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full" />
               </div>

               <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                 <div className="flex items-center space-x-3">
                   <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#0D5BFF] to-indigo-600 text-white font-black flex items-center justify-center text-sm shadow-sm">
                     {currentUser.name ? currentUser.name.charAt(0).toUpperCase() : 'U'}
                   </div>
                   <div>
                     <h4 className="text-sm font-black text-slate-800 dark:text-white leading-tight">{currentUser.name}</h4>
                     <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{currentUser.email}</p>
                   </div>
                 </div>
                 <button 
                   onClick={() => setIsMobileMenuOpen(false)}
                   className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-slate-700 dark:hover:text-white rounded-full transition-colors cursor-pointer"
                 >
                   <X className="w-5 h-5" />
                 </button>
               </div>

               <div className="flex-1 overflow-y-auto no-scrollbar p-4">
                 <Sidebar onClose={() => setIsMobileMenuOpen(false)} />
               </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main App Content View Container — intentionally omits z-index so fixed modals never trap behind sidebar */}
      <main className={`relative flex-grow p-3.5 sm:p-5 lg:p-7 overflow-x-clip ${isKeyboardOpen ? 'pb-4' : 'pb-24'} lg:pb-8 max-w-[1400px] mx-auto w-full min-w-0`}>
        <AdminPreviewBanner />
        <motion.div
          key={`${location.pathname}:${safePreviewRole}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: ROYAL_EASE }}
          className="w-full"
        >
          {children}
        </motion.div>
      </main>

      {/* Native Mobile App Bottom Dock Tab Bar (hidden while typing to avoid covering forms) */}
      {!isKeyboardOpen && (
      <div
        data-dashboard-bottom-dock="true"
        className="lg:hidden fixed bottom-0 left-0 right-0 bg-white/88 dark:bg-[#0B132B]/90 backdrop-blur-xl border-t border-blue-100/80 dark:border-blue-900/40 p-1.5 pb-safe pt-2 px-3 z-40 flex justify-around items-center shadow-[0_-10px_28px_-10px_rgba(11,19,43,0.14)]"
      >
        {navItems.map((item) => {
          const active = isActive(item.path);
          return (
            <button
              key={item.label}
              onClick={() => {
                navigate(item.path);
                setIsMobileMenuOpen(false);
              }}
              className="flex-1 max-w-[85px] relative py-1 flex flex-col items-center justify-center gap-1 cursor-pointer bg-transparent border-none outline-none active:scale-95 transition-transform duration-150"
            >
              <div 
                className={`relative px-4 py-1.5 rounded-full flex items-center justify-center transition-colors duration-150 ${
                  active 
                    ? 'text-white' 
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-dock-active-pill"
                    transition={ROYAL_SPRING}
                    className="absolute inset-0 rounded-full bg-gradient-to-r from-[#0D5BFF] to-[#2563EB] shadow-[0_6px_16px_-6px_rgba(13,91,255,0.58)] -z-10"
                  />
                )}
                <item.icon className={`w-5 h-5 ${active ? 'stroke-[2.5px]' : 'stroke-2'}`} />
                
                {/* Notification Badge */}
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute -top-1 -right-1 bg-[#E51275] text-white text-[10px] font-black h-4 min-w-[16px] px-1 rounded-full flex items-center justify-center border-2 border-white dark:border-[#111A2E] shadow-xs">
                    {item.badge}
                  </span>
                )}
              </div>
              <span 
                className={`text-[9px] font-black uppercase tracking-wider text-center transition-colors duration-200 ${
                  active 
                    ? 'text-[#0D5BFF] dark:text-blue-400 font-black' 
                    : 'text-slate-600 dark:text-slate-400 font-bold'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
      )}

      <div className="hidden lg:block">
        <NotificationCenter />
      </div>
    </div>
  );
})

export default DashboardLayout;
