/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import { LogOut } from 'lucide-react';
import { ROYAL_EASE } from './lib/motion';
import { useAppStore, consumePostLoginDestination } from './store';
import { auth } from './lib/firebase';
import { reportProductionError, isChunkOrModuleLoadError } from './lib/errorMonitoring';
import { lazyWithRetry, clearChunkReloadState, performBoundedChunkRecovery } from './utils/lazyWithRetry';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { prefetchPage, prefetchMultiple } from './utils/prefetch';
import { getCurrentAccuratePosition, watchAccuratePosition } from './utils/geocoding';
import Navbar from './components/Navbar';
import PromotionalBanner from './components/PromotionalBanner';
import OfflineIndicator from './components/OfflineIndicator';

import BeautifulSkeleton from './components/BeautifulSkeleton';

// Lazy-load authenticated shell & overlays so public pages stay ultra-fast
const DashboardLayout = lazyWithRetry(() => import('./components/DashboardLayout'), 'DashboardLayout');
const DeadlineNotifier = lazyWithRetry(() => import('./components/DeadlineNotifier'), 'DeadlineNotifier');
const MessageToastCenter = lazyWithRetry(() => import('./components/MessageToastCenter'), 'MessageToastCenter');
const GuidedTour = lazyWithRetry(() => import('./components/GuidedTour'), 'GuidedTour');

// Lazy load route-level components with automatic transient retry & post-deploy chunk recovery
const Home = lazyWithRetry(() => import('./pages/Home'), 'Home');
const Login = lazyWithRetry(() => import('./pages/Login'), 'Login');
const Signup = lazyWithRetry(() => import('./pages/Signup'), 'Signup');
const DashboardRouter = lazyWithRetry(() => import('./pages/DashboardRouter'), 'DashboardRouter');
const Messages = lazyWithRetry(() => import('./pages/Messages'), 'Messages');
const TeacherProfile = lazyWithRetry(() => import('./pages/TeacherProfile'), 'TeacherProfile');
const TuitionDetail = lazyWithRetry(() => import('./pages/TuitionDetail'), 'TuitionDetail');
const ResetPassword = lazyWithRetry(() => import('./pages/ResetPassword'), 'ResetPassword');
const CompleteGoogleAccount = lazyWithRetry(() => import('./pages/CompleteGoogleAccount'), 'CompleteGoogleAccount');
const About = lazyWithRetry(() => import('./pages/About'), 'About');
const HowItWorks = lazyWithRetry(() => import('./pages/HowItWorks'), 'HowItWorks');
const Contact = lazyWithRetry(() => import('./pages/Contact'), 'Contact');
const Faq = lazyWithRetry(() => import('./pages/Faq'), 'Faq');
const TutorDirectoryLanding = lazyWithRetry(() => import('./pages/TutorDirectoryLanding'), 'TutorDirectoryLanding');
const NotFound = lazyWithRetry(() => import('./pages/NotFound'), 'NotFound');

const LoadingScreen = () => <BeautifulSkeleton />;

function ProtectedRoute({ children, allowedRoles }: { children: React.ReactNode, allowedRoles?: string[] }) {
  const isInitialized = useAppStore(state => state.isInitialized);
  const currentUser = useAppStore(state => state.currentUser);
  if (!isInitialized) return <LoadingScreen />;
  if (!currentUser) return <Navigate to="/login" replace />;
  
  // @ts-ignore
  if (currentUser.isBlocked) {
    return (
      <div className="min-h-screen bg-[#0B132B] flex items-center justify-center p-6 text-center">
        <div className="max-w-md w-full bg-slate-900/95 border border-rose-500/25 rounded-3xl p-8 sm:p-10 shadow-2xl">
          <div className="w-14 h-14 bg-rose-500/12 rounded-2xl flex items-center justify-center mx-auto mb-5 border border-rose-500/30">
            <svg className="w-7 h-7 text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.25} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h2 className="text-xl font-extrabold font-heading text-white tracking-tight mb-2">Account Suspended</h2>
          <p className="text-sm font-medium text-slate-300 leading-relaxed mb-5">
            Your account access has been paused due to a compliance or terms of service review. Please contact EduTrack support if you believe this is a mistake.
          </p>
          <div className="inline-flex items-center px-3 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700/70 text-xs font-semibold text-blue-300 tabular-nums mb-6">
            Ref ID: {(currentUser.id || 'USER').substring(0, 12).toUpperCase()}
          </div>
          <button 
            type="button"
            onClick={() => useAppStore.getState().logout()}
            className="w-full min-h-[44px] px-6 py-3 bg-slate-800 hover:bg-rose-600 text-white rounded-xl text-sm font-semibold transition-colors shadow-sm cursor-pointer border border-slate-700 hover:border-rose-500"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  if (allowedRoles && !allowedRoles.includes(currentUser.role)) return <Navigate to="/dashboard" replace />;
  return (
    <Suspense fallback={<LoadingScreen />}>
      <DashboardLayout>{children}</DashboardLayout>
    </Suspense>
  );
}

function LayoutWrapper() {
  const isInitialized = useAppStore(state => state.isInitialized);
  const theme = useAppStore(state => state.theme);
  const isLoggingOut = useAppStore(state => state.isLoggingOut);
  const currentUser = useAppStore(state => state.currentUser);
  const pendingGoogleOnboarding = useAppStore(state => state.pendingGoogleOnboarding);
  const location = useLocation();
  const navigate = useNavigate();

  // Clear any temporary chunk-reload guard once the app has mounted and rendered cleanly
  React.useEffect(() => {
    const timer = setTimeout(() => {
      clearChunkReloadState();
    }, 3000);
    return () => clearTimeout(timer);
  }, [location.pathname]);

  React.useEffect(() => {
    if (isInitialized) {
      // Idle pre-fetching for high-traffic entry points
      if (!currentUser) {
        prefetchMultiple(['Login', 'Signup']);
      } else {
        prefetchMultiple(['DashboardRouter', 'Messages']);
        if (currentUser.role === 'admin') prefetchPage('AdminDashboard');
        if (currentUser.role === 'tutor') prefetchPage('TutorDashboard');
        if (currentUser.role === 'student') prefetchPage('StudentDashboard');
      }
    }
  }, [isInitialized, currentUser?.id, currentUser?.role]);

  React.useEffect(() => {
    if (pendingGoogleOnboarding && !currentUser && location.pathname !== '/complete-account') {
      navigate('/complete-account', { replace: true });
      return;
    }
    if (currentUser && (location.pathname === '/login' || location.pathname === '/signup' || location.pathname === '/complete-account')) {
      const targetDest = consumePostLoginDestination('/dashboard');
      navigate(targetDest, { replace: true });
    }
  }, [currentUser, pendingGoogleOnboarding, location.pathname, navigate]);

  React.useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  React.useEffect(() => {
    if (isLoggingOut) {
      // Direct routing back to home screen immediately on logout to sync backdrop
      navigate('/', { replace: true });
    }
  }, [isLoggingOut, navigate]);

  // Set up global FCM token receiver callback to bridge with Android App or other senders
  React.useEffect(() => {
    (window as any).onFcmTokenReceived = async (token: string) => {
      if (!token || typeof token !== 'string') return;

      try {
        localStorage.setItem('fcm_token', token);
      } catch {}

      // Only register with backend when user has an authenticated Firebase session
      const activeUser = useAppStore.getState().currentUser;
      const fbUser = auth.currentUser;
      if (fbUser) {
        try {
          const idToken = await fbUser.getIdToken();
          await fetch('/api/save-fcm-token', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ token }),
          });
        } catch (err) {
          console.warn('[FCM Bridge] Server token save warning:', err);
        }
      }

      // Associate with current user in Firestore if authenticated
      if (activeUser && fbUser?.uid === activeUser.id && activeUser.fcmToken !== token) {
        useAppStore.getState().updateUser(activeUser.id, { fcmToken: token }).catch(() => {});
      }
    };

    return () => {
      delete (window as any).onFcmTokenReceived;
    };
  }, []);

  // Sync token to user document only after Firebase Auth token is restored for this user
  React.useEffect(() => {
    if (currentUser?.id && auth.currentUser?.uid === currentUser.id) {
      try {
        const storedToken = localStorage.getItem('fcm_token');
        if (storedToken && currentUser.fcmToken !== storedToken) {
          useAppStore.getState().updateUser(currentUser.id, { fcmToken: storedToken }).catch(() => {});
        }
      } catch {}
    }
  }, [currentUser?.id, currentUser?.fcmToken]);

  // Active Presence Lifecycle Sync (without unconditional background GPS tracking)
  React.useEffect(() => {
    if (!currentUser?.id) return;
    const userId = currentUser.id;

    // 1. Mark user online on active mount
    useAppStore.getState().setUserActiveStatus(userId, true);

    // 2. Tab visibility and browser close lifecycle handlers
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        useAppStore.getState().setUserActiveStatus(userId, false);
      } else if (document.visibilityState === 'visible') {
        useAppStore.getState().setUserActiveStatus(userId, true);
      }
    };

    const handleBeforeUnload = () => {
      useAppStore.getState().setUserActiveStatus(userId, false);
    };

    // 3. Inactivity timer (marks user inactive if idle for 8 mins)
    let idleTimer: any = null;
    const resetIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      const currentOnline = useAppStore.getState().currentUser?.isOnline;
      if (currentOnline === false && document.visibilityState === 'visible') {
        useAppStore.getState().setUserActiveStatus(userId, true);
      }
      idleTimer = setTimeout(() => {
        useAppStore.getState().setUserActiveStatus(userId, false);
      }, 8 * 60 * 1000);
    };

    resetIdleTimer();

    const activityEvents = ['mousemove', 'keydown', 'touchstart', 'scroll', 'click'];
    const onUserActivity = () => {
      resetIdleTimer();
    };

    activityEvents.forEach(evt => window.addEventListener(evt, onUserActivity, { passive: true }));
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      if (idleTimer) clearTimeout(idleTimer);
      activityEvents.forEach(evt => window.removeEventListener(evt, onUserActivity));
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [currentUser?.id]);

  // Phase 8 GPS Privacy & Safety: Only watch GPS coordinates when a Tutor has explicitly enabled live tracking (isTrackingOn === true)
  React.useEffect(() => {
    if (!currentUser?.id || currentUser.role !== 'tutor' || !currentUser.isTrackingOn) return;
    if (typeof window === 'undefined' || !('geolocation' in navigator)) return;

    const userId = currentUser.id;
    let lastUpdate = 0;

    getCurrentAccuratePosition(
      (pos) => {
        lastUpdate = Date.now();
        useAppStore.getState().updateLocation(userId, pos.coords.latitude, pos.coords.longitude);
      },
      () => {}
    );

    const watchId = watchAccuratePosition(
      (pos) => {
        const now = Date.now();
        if (now - lastUpdate > 30000) {
          lastUpdate = now;
          useAppStore.getState().updateLocation(userId, pos.coords.latitude, pos.coords.longitude);
        }
      },
      () => {}
    );

    return () => {
      if (watchId !== null && 'geolocation' in navigator) {
        try {
          navigator.geolocation.clearWatch(watchId);
        } catch (e) {}
      }
    };
  }, [currentUser?.id, currentUser?.role, currentUser?.isTrackingOn]);

  React.useEffect(() => {
    const handleGlobalError = (event: ErrorEvent) => {
      const targetError = event.error || event.message;
      if (isChunkOrModuleLoadError(targetError)) {
        void performBoundedChunkRecovery();
      }
      void reportProductionError(targetError, {
        section: 'window.onerror',
        userId: useAppStore.getState().currentUser?.id,
      });
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      if (isChunkOrModuleLoadError(reason)) {
        event.preventDefault();
        void performBoundedChunkRecovery();
      }
      void reportProductionError(reason, {
        category: isChunkOrModuleLoadError(reason) ? 'CHUNK_LOAD_ERROR' : 'UNHANDLED_REJECTION',
        section: 'window.onunhandledrejection',
        userId: useAppStore.getState().currentUser?.id,
      });
    };

    window.addEventListener('error', handleGlobalError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    return () => {
      window.removeEventListener('error', handleGlobalError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, []);

  const isAuthPage = location.pathname.startsWith('/dashboard') || location.pathname === '/messages';

  const routeGroupKey = location.pathname.startsWith('/dashboard')
    ? '/dashboard'
    : location.pathname;

  return (
    <div className="min-h-screen bg-transparent text-[#0F172A] dark:text-[#F8FAFC] flex flex-col font-sans relative">
      <OfflineIndicator />
      {currentUser && (
        <AppErrorBoundary level="widget" sectionName="Notifications">
          <Suspense fallback={null}>
            <DeadlineNotifier />
            <MessageToastCenter />
            <GuidedTour />
          </Suspense>
        </AppErrorBoundary>
      )}
      {!isAuthPage && <PromotionalBanner />}
      {!isAuthPage && <Navbar />}
      <main className="flex-grow relative z-10">
        <AppErrorBoundary level="route" sectionName="Page Content" resetKey={location.pathname}>
          <Suspense fallback={<LoadingScreen />}>
            <motion.div
              key={routeGroupKey}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, ease: ROYAL_EASE }}
              className="relative min-h-full"
            >
              <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/about" element={<About />} />
              <Route path="/how-it-works" element={<HowItWorks />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="/faq" element={<Faq />} />
              <Route path="/tutors/:slug" element={<TutorDirectoryLanding />} />
              <Route path="/login" element={<Login />} />
              <Route path="/signup" element={<Signup />} />
              <Route path="/complete-account" element={<CompleteGoogleAccount />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/teachers/:id" element={<TeacherProfile />} />
              <Route path="/tuitions/:id" element={<TuitionDetail />} />
              <Route path="/tuitions" element={<Navigate to="/#curriculums" replace />} />
              <Route path="/dashboard/*" element={
                <ProtectedRoute>
                  <DashboardRouter />
                </ProtectedRoute>
              } />
              <Route path="/messages" element={
                <ProtectedRoute>
                  <Messages />
                </ProtectedRoute>
              } />
              <Route path="*" element={<NotFound />} />
              </Routes>
            </motion.div>
          </Suspense>
        </AppErrorBoundary>
      </main>

      {/* Refined Fullscreen Logout Transition Overlay */}
      <AnimatePresence>
        {isLoggingOut && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: ROYAL_EASE }}
            className="fixed inset-0 z-[9999] bg-[#070D1F]/92 flex flex-col items-center justify-center p-6 backdrop-blur-xl"
          >
            <div className="absolute top-[-10%] right-[-5%] w-[50%] h-[50%] bg-[#0D5BFF]/20 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute bottom-[-10%] left-[-5%] w-[40%] h-[40%] bg-blue-700/15 rounded-full blur-3xl pointer-events-none" />

            <motion.div
              initial={{ scale: 0.94, opacity: 0, y: 14 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0, y: -8 }}
              transition={{ duration: 0.24, ease: ROYAL_EASE }}
              className="max-w-sm w-full bg-[#111A2E]/90 border border-blue-400/20 rounded-3xl p-10 text-center shadow-[0_28px_70px_-20px_rgba(2,6,23,0.85)] flex flex-col items-center justify-center relative overflow-hidden"
            >
              <div className="relative mb-6 w-16 h-16 flex items-center justify-center">
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ repeat: Infinity, duration: 1.2, ease: 'linear' }}
                  className="absolute inset-0 rounded-full border-[3px] border-t-[#0D5BFF] border-r-blue-400/30 border-b-transparent border-l-transparent"
                />
                <div className="w-12 h-12 bg-[#162240] rounded-2xl flex items-center justify-center border border-blue-400/20">
                  <LogOut className="w-5 h-5 text-blue-300" />
                </div>
              </div>

              <h3 className="text-lg font-extrabold font-heading text-white tracking-tight mb-1.5">
                Signing Out Safely
              </h3>
              <p className="text-xs font-medium text-slate-300 leading-relaxed max-w-[260px]">
                Closing your session and clearing private credentials. Returning to EduTrack home...
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AppErrorBoundary level="app" sectionName="EduTrack Application">
        <Router>
          <LayoutWrapper />
        </Router>
      </AppErrorBoundary>
    </MotionConfig>
  );
}

