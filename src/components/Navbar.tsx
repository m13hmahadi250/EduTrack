import React, { memo, useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  LogOut,
  User as UserIcon,
  MessageSquare,
  Menu,
  X,
  LayoutGrid,
  ChevronDown,
  ShieldCheck,
  Compass,
} from 'lucide-react';
import { useAppStore } from '../store';
import { useShallow } from 'zustand/react/shallow';
import { Logo } from './Logo';
import { motion, AnimatePresence } from 'motion/react';
import { prefetchPage } from '../utils/prefetch';
import { useBackHandler } from '../utils/mobileWebView';
import UserAvatar from './UserAvatar';
import ThemeToggleButton from './ThemeToggleButton';
import { ROYAL_EASE, ROYAL_SPRING, dropdownVariants } from '../lib/motion';

const getFormattedName = (fullName: string) => {
  if (!fullName) return '';
  const words = fullName.trim().split(/\s+/);
  if (words.length === 3) {
    return words[1];
  } else if (words.length === 2) {
    return words[0];
  }
  return words[0] || fullName;
};

const getUserInitials = (fullName: string) => {
  if (!fullName) return 'ET';
  const clean = fullName.trim();
  const words = clean.split(/\s+/);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
};

const Navbar = memo(() => {
  const { currentUser, logout, theme, toggleTheme } = useAppStore(
    useShallow((s) => ({
      currentUser: s.currentUser,
      logout: s.logout,
      theme: s.theme,
      toggleTheme: s.toggleTheme,
    }))
  );
  const unreadCount = useAppStore((s) => {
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileDropdownRef = useRef<HTMLDivElement>(null);

  useBackHandler(mobileMenuOpen, () => setMobileMenuOpen(false), 'nav-mobile-menu');
  useBackHandler(profileMenuOpen, () => setProfileMenuOpen(false), 'nav-profile-menu');

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileDropdownRef.current && !profileDropdownRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = () => {
    setProfileMenuOpen(false);
    setMobileMenuOpen(false);
    logout();
    navigate('/');
  };

  const isHome = location.pathname === '/';
  const currentHash = location.hash;

  const handleSectionNavigation = (e: React.MouseEvent, targetHash: string) => {
    setMobileMenuOpen(false);
    if (isHome) {
      e.preventDefault();
      if (!targetHash || targetHash === '#top') {
        window.history.replaceState(null, '', '/');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const id = targetHash.replace('#', '');
      const el = document.getElementById(id);
      if (el) {
        window.history.replaceState(null, '', `/${targetHash}`);
        el.scrollIntoView({ behavior: 'smooth' });
      }
    }
  };

  const isNavActive = (item: 'home' | 'find' | 'become' | 'how' | 'help') => {
    if (item === 'become') return location.pathname === '/signup';
    if (!isHome) return false;
    if (item === 'home') return currentHash === '' || currentHash === '#top';
    if (item === 'find') return currentHash === '#find-tutors';
    if (item === 'how') return currentHash === '#how-it-works';
    if (item === 'help') return currentHash === '#faq' || currentHash === '#safety';
    return false;
  };

  return (
    <header className="sticky top-0 z-50 w-full px-2.5 sm:px-5 lg:px-7 pt-2 pb-1.5 pointer-events-none">
      <nav className="pointer-events-auto max-w-[1360px] mx-auto rounded-2xl md:rounded-full liquid-glass-nav-pill text-[#0B132B] dark:text-slate-100 transition-all duration-200 relative">
        <div className="px-3.5 sm:px-6 lg:px-7">
          <div className="flex justify-between items-center h-14 sm:h-[62px] gap-2">
            {/* Left: Original EduTrack Logo & Brand Title */}
            <div className="flex items-center shrink-0">
              <Link
                to="/"
                onClick={(e) => handleSectionNavigation(e, '#top')}
                className="flex items-center space-x-2 sm:space-x-2.5 group rounded-xl py-1 pr-1 sm:pr-1.5 transition-colors duration-200"
              >
                <Logo className="w-8 h-8 sm:w-9 sm:h-9" />
                <span className="text-lg sm:text-[22px] font-black font-heading text-[#0B132B] dark:text-white tracking-tight select-none transition-colors duration-200 group-hover:text-[#0D5BFF] dark:group-hover:text-blue-400">
                  EduTrack
                </span>
              </Link>
            </div>

            {/* Center: Minimal, Professional Navigation Links with Smooth Sliding Indicator */}
            <div className="hidden md:flex items-center space-x-5 lg:space-x-7 text-[13.5px] font-semibold text-slate-700 dark:text-slate-200">
            <Link
              to="/"
              onClick={(e) => handleSectionNavigation(e, '#top')}
              className={`relative py-2 whitespace-nowrap shrink-0 transition-colors duration-150 ${
                isNavActive('home')
                  ? 'text-[#0D5BFF] dark:text-blue-400 font-bold'
                  : 'text-slate-700 dark:text-slate-200 hover:text-[#0D5BFF] dark:hover:text-blue-400'
              }`}
            >
              Home
              {isNavActive('home') && (
                <motion.span
                  layoutId="navbar-active-underline"
                  transition={ROYAL_SPRING}
                  className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-[#0D5BFF] to-[#3B82F6] rounded-full"
                />
              )}
            </Link>

            <Link
              to="/#find-tutors"
              onClick={(e) => handleSectionNavigation(e, '#find-tutors')}
              className={`relative py-2 whitespace-nowrap shrink-0 transition-colors duration-150 ${
                isNavActive('find')
                  ? 'text-[#0D5BFF] dark:text-blue-400 font-bold'
                  : 'text-slate-700 dark:text-slate-200 hover:text-[#0D5BFF] dark:hover:text-blue-400'
              }`}
            >
              Find a Tutor
              {isNavActive('find') && (
                <motion.span
                  layoutId="navbar-active-underline"
                  transition={ROYAL_SPRING}
                  className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-[#0D5BFF] to-[#3B82F6] rounded-full"
                />
              )}
            </Link>

            <Link
              to={currentUser?.role === 'tutor' ? '/dashboard' : '/signup?role=tutor'}
              onMouseEnter={() => prefetchPage('Signup')}
              className={`relative py-2 whitespace-nowrap shrink-0 transition-colors duration-150 ${
                isNavActive('become')
                  ? 'text-[#0D5BFF] dark:text-blue-400 font-bold'
                  : 'text-slate-700 dark:text-slate-200 hover:text-[#0D5BFF] dark:hover:text-blue-400'
              }`}
            >
              Become a Tutor
              {isNavActive('become') && (
                <motion.span
                  layoutId="navbar-active-underline"
                  transition={ROYAL_SPRING}
                  className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-[#0D5BFF] to-[#3B82F6] rounded-full"
                />
              )}
            </Link>

            <Link
              to="/#how-it-works"
              onClick={(e) => handleSectionNavigation(e, '#how-it-works')}
              className={`relative py-2 whitespace-nowrap shrink-0 transition-colors duration-150 ${
                isNavActive('how')
                  ? 'text-[#0D5BFF] dark:text-blue-400 font-bold'
                  : 'text-slate-700 dark:text-slate-200 hover:text-[#0D5BFF] dark:hover:text-blue-400'
              }`}
            >
              How It Works
              {isNavActive('how') && (
                <motion.span
                  layoutId="navbar-active-underline"
                  transition={ROYAL_SPRING}
                  className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-[#0D5BFF] to-[#3B82F6] rounded-full"
                />
              )}
            </Link>

            <Link
              to="/#faq"
              onClick={(e) => handleSectionNavigation(e, '#faq')}
              className={`relative py-2 whitespace-nowrap shrink-0 transition-colors duration-150 ${
                isNavActive('help')
                  ? 'text-[#0D5BFF] dark:text-blue-400 font-bold'
                  : 'text-slate-700 dark:text-slate-200 hover:text-[#0D5BFF] dark:hover:text-blue-400'
              }`}
            >
              Help
              {isNavActive('help') && (
                <motion.span
                  layoutId="navbar-active-underline"
                  transition={ROYAL_SPRING}
                  className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-[#0D5BFF] to-[#3B82F6] rounded-full"
                />
              )}
            </Link>
          </div>

            {/* Right: Dashboard & User Profile Controls / Auth Actions */}
            <div className="flex items-center space-x-1.5 sm:space-x-2.5 shrink-0">
              <ThemeToggleButton
                theme={theme}
                onToggle={toggleTheme}
                className="min-w-[40px] min-h-[40px]"
              />

              {currentUser ? (
                <div className="flex items-center space-x-1.5 sm:space-x-2.5">
                  <Link
                    to="/messages"
                    onMouseEnter={() => prefetchPage('Messages')}
                    onFocus={() => prefetchPage('Messages')}
                    className="liquid-glass-control relative w-10 h-10 rounded-[14px] text-slate-700 dark:text-slate-200 hover:text-[#0D5BFF] dark:hover:text-blue-300 hover:border-blue-300/80 dark:hover:border-blue-400/45 transition-all duration-150 border hidden sm:flex items-center justify-center"
                    title="Messages"
                  >
                    <MessageSquare className="h-[17px] w-[17px]" />
                    {unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#E51275] text-white text-[9px] font-bold flex items-center justify-center">
                        {unreadCount > 9 ? '9+' : unreadCount}
                      </span>
                    )}
                  </Link>

                  {/* Dashboard Glass Pill Button */}
                  <Link
                    to="/dashboard"
                    onMouseEnter={() => {
                      prefetchPage('DashboardRouter');
                      if (currentUser?.role === 'admin') prefetchPage('AdminDashboard');
                      if (currentUser?.role === 'tutor') prefetchPage('TutorDashboard');
                      if (currentUser?.role === 'student') prefetchPage('StudentDashboard');
                    }}
                    onFocus={() => {
                      prefetchPage('DashboardRouter');
                      if (currentUser?.role === 'admin') prefetchPage('AdminDashboard');
                      if (currentUser?.role === 'tutor') prefetchPage('TutorDashboard');
                      if (currentUser?.role === 'student') prefetchPage('StudentDashboard');
                    }}
                    className="liquid-glass-control inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 h-10 rounded-full border text-xs sm:text-sm font-bold text-[#0B132B] dark:text-white hover:border-[#0D5BFF]/60 hover:text-[#0D5BFF] dark:hover:border-blue-400/60 transition-all duration-150 active:scale-[0.98]"
                    aria-label="Dashboard"
                  >
                    <LayoutGrid className="w-4 h-4 text-[#0B132B] dark:text-slate-200 shrink-0" />
                    <span className="hidden min-[380px]:inline">Dashboard</span>
                  </Link>

                  <div className="hidden sm:block h-6 w-px bg-slate-900/10 dark:bg-white/15" />

                  {/* Profile Avatar + Name Dropdown */}
                  <div className="relative" ref={profileDropdownRef}>
                    <button
                      type="button"
                      onClick={() => setProfileMenuOpen((prev) => !prev)}
                      className="flex items-center gap-1.5 sm:gap-2.5 h-10 py-1 px-1 sm:px-2 rounded-full hover:bg-white/55 dark:hover:bg-slate-800/55 transition-colors duration-150 cursor-pointer"
                      aria-expanded={profileMenuOpen}
                      aria-haspopup="true"
                    >
                      <UserAvatar
                        src={currentUser.profileImage}
                        name={currentUser.name}
                        className="h-8 w-8 sm:h-9 sm:w-9 rounded-full border border-white/85 dark:border-slate-700/80 shadow-xs"
                        fallbackClassName="bg-blue-100 dark:bg-blue-950/80 text-[#0B132B] dark:text-blue-200"
                        textClassName="font-bold text-xs"
                      />
                      <span className="font-bold text-[13px] uppercase tracking-[0.03em] text-[#0B132B] dark:text-white hidden lg:block max-w-[116px] truncate">
                        {getFormattedName(currentUser.name)}
                      </span>
                      <ChevronDown className={`w-4 h-4 text-slate-500 dark:text-slate-400 hidden sm:block transition-transform duration-150 ${profileMenuOpen ? 'rotate-180' : ''}`} />
                    </button>

                  <AnimatePresence>
                    {profileMenuOpen && (
                      <motion.div
                        variants={dropdownVariants}
                        initial="hidden"
                        animate="visible"
                        exit="exit"
                        className="liquid-glass-popover absolute right-0 mt-2.5 w-60 rounded-2xl border py-2 z-50"
                      >
                        <div className="px-4 py-2.5 border-b border-slate-900/10 dark:border-white/10">
                          <p className="text-xs font-bold text-[#0B132B] dark:text-white truncate">
                            {currentUser.name}
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                            {currentUser.email}
                          </p>
                          <span className="inline-flex items-center gap-1 mt-1.5 px-2 py-0.5 rounded-md bg-blue-500/10 dark:bg-blue-400/15 text-[#0D5BFF] dark:text-blue-300 text-[10px] font-bold uppercase tracking-wider">
                            <ShieldCheck className="w-3 h-3" />
                            {currentUser.role === 'tutor' ? 'Tutor Account' : currentUser.role === 'admin' ? 'Administrator' : 'Student Account'}
                          </span>
                        </div>

                        <div className="py-1.5 px-1.5 space-y-0.5">
                          <Link
                            to="/dashboard"
                            onClick={() => setProfileMenuOpen(false)}
                            className="flex items-center gap-2.5 px-3 min-h-[40px] rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-500/10 dark:hover:bg-white/[0.07] hover:text-[#0D5BFF] dark:hover:text-white transition-colors"
                          >
                            <LayoutGrid className="w-4 h-4 text-[#0D5BFF] dark:text-blue-400" />
                            <span>Open Dashboard</span>
                          </Link>
                          <Link
                            to={currentUser.role === 'admin' ? '/dashboard/account' : '/dashboard/profile'}
                            onClick={() => setProfileMenuOpen(false)}
                            className="flex items-center gap-2.5 px-3 min-h-[40px] rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-500/10 dark:hover:bg-white/[0.07] hover:text-[#0D5BFF] dark:hover:text-white transition-colors"
                          >
                            <UserIcon className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                            <span>My Profile</span>
                          </Link>
                          <Link
                            to="/messages"
                            onClick={() => setProfileMenuOpen(false)}
                            className="flex items-center justify-between px-3 min-h-[40px] rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-500/10 dark:hover:bg-white/[0.07] hover:text-[#0D5BFF] dark:hover:text-white transition-colors"
                          >
                            <span className="flex items-center gap-2.5">
                              <MessageSquare className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                              <span>Messages</span>
                            </span>
                            {unreadCount > 0 && (
                              <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-[#E51275] text-white tabular-nums">
                                {unreadCount}
                              </span>
                            )}
                          </Link>
                          {currentUser.role !== 'admin' && (
                            <button
                              type="button"
                              onClick={() => {
                                setProfileMenuOpen(false);
                                const triggerTour = () =>
                                  window.dispatchEvent(
                                    new CustomEvent('start-edutrack-tour', { detail: { replay: true } })
                                  );
                                if (!location.pathname.startsWith('/dashboard')) {
                                  navigate('/dashboard');
                                  window.setTimeout(triggerTour, 120);
                                } else {
                                  triggerTour();
                                }
                              }}
                              className="w-full flex items-center gap-2.5 px-3 min-h-[40px] rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-500/10 dark:hover:bg-white/[0.07] hover:text-[#0D5BFF] dark:hover:text-white transition-colors cursor-pointer text-left"
                            >
                              <Compass className="w-4 h-4 text-[#0D5BFF] dark:text-blue-400" />
                              <span>Quick Start Tour</span>
                            </button>
                          )}
                        </div>

                        <div className="border-t border-slate-900/10 dark:border-white/10 pt-1.5 px-1.5">
                          <button
                            type="button"
                            onClick={handleLogout}
                            className="w-full flex items-center gap-2.5 px-3 min-h-[40px] rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                          >
                            <LogOut className="w-4 h-4" />
                            <span>Sign Out</span>
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                    className="liquid-glass-control md:hidden min-w-[40px] min-h-[40px] p-2 rounded-[14px] text-slate-700 dark:text-slate-200 hover:text-[#0D5BFF] transition-colors cursor-pointer border flex items-center justify-center"
                    aria-label="Toggle Mobile Menu"
                  >
                    {mobileMenuOpen ? <X className="w-5 h-5 text-rose-500" /> : <Menu className="w-5 h-5 text-[#0D5BFF]" />}
                  </button>
                </div>
              ) : (
                <div className="flex items-center space-x-1.5 sm:space-x-2.5">
                  <Link
                    id="sign-in-button"
                    to="/login"
                    onMouseEnter={() => prefetchPage('Login')}
                    onFocus={() => prefetchPage('Login')}
                    className="bg-gradient-to-r from-[#0D5BFF] to-[#2563EB] hover:from-[#0B4FE0] hover:to-[#1D4ED8] text-white px-4 sm:px-5 h-10 inline-flex items-center justify-center rounded-full font-bold text-xs sm:text-sm transition-all duration-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_18px_-6px_rgba(13,91,255,0.55)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.36),0_10px_24px_-6px_rgba(13,91,255,0.65)] active:scale-[0.97] whitespace-nowrap"
                  >
                    Sign In
                  </Link>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                    className="liquid-glass-control md:hidden min-w-[40px] min-h-[40px] p-2 rounded-[14px] text-slate-700 dark:text-slate-200 hover:text-[#0D5BFF] transition-colors cursor-pointer border flex items-center justify-center"
                    aria-label="Toggle Mobile Menu"
                  >
                    {mobileMenuOpen ? <X className="w-5 h-5 text-rose-500" /> : <Menu className="w-5 h-5 text-[#0D5BFF] dark:text-blue-400" />}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Menu Dropdown Overlay */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2, ease: ROYAL_EASE }}
              className="liquid-glass-popover md:hidden absolute top-full left-0 right-0 mt-2 rounded-2xl max-h-[calc(100dvh-5.5rem)] overflow-y-auto border px-4 sm:px-5 py-4 sm:py-5"
            >
            <div className="flex flex-col space-y-2 font-sans">
              <Link
                to="/"
                onClick={(e) => handleSectionNavigation(e, '#top')}
                className="min-h-[44px] flex items-center px-4 py-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-900/65 font-semibold text-sm text-slate-800 dark:text-slate-100 border border-slate-200/75 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-500/40 transition-colors"
              >
                Home
              </Link>
              <Link
                to="/#find-tutors"
                onClick={(e) => handleSectionNavigation(e, '#find-tutors')}
                className="min-h-[44px] flex items-center px-4 py-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-900/65 font-semibold text-sm text-slate-800 dark:text-slate-100 border border-slate-200/75 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-500/40 transition-colors"
              >
                Find a Tutor
              </Link>
              <Link
                to={currentUser?.role === 'tutor' ? '/dashboard' : '/signup?role=tutor'}
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] flex items-center px-4 py-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-900/65 font-semibold text-sm text-slate-800 dark:text-slate-100 border border-slate-200/75 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-500/40 transition-colors"
              >
                Become a Tutor
              </Link>
              <Link
                to="/#how-it-works"
                onClick={(e) => handleSectionNavigation(e, '#how-it-works')}
                className="min-h-[44px] flex items-center px-4 py-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-900/65 font-semibold text-sm text-slate-800 dark:text-slate-100 border border-slate-200/75 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-500/40 transition-colors"
              >
                How It Works
              </Link>
              <Link
                to="/#faq"
                onClick={(e) => handleSectionNavigation(e, '#faq')}
                className="min-h-[44px] flex items-center px-4 py-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-900/65 font-semibold text-sm text-slate-800 dark:text-slate-100 border border-slate-200/75 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-500/40 transition-colors"
              >
                Help
              </Link>

              {!currentUser ? (
                <div className="pt-2 flex flex-col gap-2">
                  <Link
                    to="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full min-h-[44px] flex items-center justify-center py-3 bg-[#0D5BFF] hover:bg-[#0B4FE0] text-white font-bold text-sm rounded-xl shadow-sm transition-colors"
                  >
                    Sign In
                  </Link>
                  <Link
                    to="/signup"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full min-h-[44px] flex items-center justify-center py-3 bg-[#0B132B] dark:bg-white text-white dark:text-[#0B132B] font-bold text-sm rounded-xl transition-colors"
                  >
                    Create Account
                  </Link>
                </div>
              ) : (
                <div className="pt-2 border-t border-slate-200/75 dark:border-slate-800 flex flex-col gap-2">
                  <Link
                    to="/dashboard"
                    onClick={() => setMobileMenuOpen(false)}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0D5BFF]/10 text-[#0D5BFF] dark:text-blue-300 font-bold text-sm border border-[#0D5BFF]/30 flex items-center gap-2"
                  >
                    <LayoutGrid className="w-4 h-4" />
                    <span>Dashboard ({currentUser.role})</span>
                  </Link>
                  <Link
                    to="/messages"
                    onClick={() => setMobileMenuOpen(false)}
                    className="min-h-[44px] flex items-center justify-between px-4 py-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-900/65 font-semibold text-sm text-slate-800 dark:text-slate-100 border border-slate-200/75 dark:border-slate-800"
                  >
                    <span>Messages</span>
                    {unreadCount > 0 && (
                      <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-[#E51275] text-white tabular-nums">
                        {unreadCount}
                      </span>
                    )}
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full min-h-[44px] text-left px-4 py-2.5 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 font-bold text-sm border border-rose-500/20 cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
        </AnimatePresence>
      </nav>
    </header>
  );
});

export default Navbar;
