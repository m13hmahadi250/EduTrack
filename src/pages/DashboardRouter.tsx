import React, { Suspense, memo } from 'react';
import { useLocation } from 'react-router-dom';
import { useAppStore } from '../store';
import { ShieldAlert, LogOut } from 'lucide-react';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { AppErrorBoundary } from '../components/AppErrorBoundary';
import SEOHead from '../components/SEOHead';
import BeautifulSkeleton from '../components/BeautifulSkeleton';
import {
  getAdminPreviewLabel,
  isAdminPreviewActive,
  resolveSafeAdminPreviewRole,
} from '../../shared/adminPreview';

const AdminDashboard = lazyWithRetry(() => import('./dashboard/AdminDashboard'), 'AdminDashboard');
const TutorDashboard = lazyWithRetry(() => import('./dashboard/TutorDashboard'), 'TutorDashboard');
const StudentDashboard = lazyWithRetry(() => import('./dashboard/StudentDashboard'), 'StudentDashboard');

const DashboardLoading = () => <BeautifulSkeleton />;

const BlockedScreen = () => {
  const logout = useAppStore(state => state.logout);
  return (
    <div className="flex flex-col items-center justify-center min-h-[80vh] px-4 py-12 text-center" id="blocked-screen-container">
      <div className="royal-surface rounded-3xl p-8 sm:p-10 max-w-md w-full flex flex-col items-center">
        <div className="w-16 h-16 bg-rose-50 dark:bg-rose-950/30 text-rose-500 rounded-2xl flex items-center justify-center mb-5 border border-rose-200/70 dark:border-rose-900/40">
          <ShieldAlert className="w-8 h-8" />
        </div>
        
        <h2 className="text-xl font-black text-slate-800 dark:text-white tracking-tight mb-2.5">
          Account Suspension Notice
        </h2>
        
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium leading-relaxed mb-6">
          Your account on <span className="font-bold text-[#0D5BFF] dark:text-blue-400">EduTrack Bangladesh</span> has been suspended by an administrator due to security directives or policy violations.
        </p>

        <div className="bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 p-4 rounded-2xl w-full mb-6 font-mono text-[11px] text-slate-500 dark:text-slate-300 flex flex-col gap-1">
          <span className="font-bold text-slate-700 dark:text-slate-200">Support Inquiry Channel:</span>
          <span>edutrackbangladesh@gmail.com</span>
        </div>

        <button
          onClick={() => logout()}
          className="w-full px-6 py-3.5 bg-gradient-to-r from-[#0B132B] to-[#162652] dark:from-[#0D5BFF] dark:to-[#2563EB] text-white rounded-xl text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg hover:shadow-xl active:scale-[0.98]"
        >
          <LogOut className="w-4 h-4" />
          Sign out of Account
        </button>
      </div>
    </div>
  );
};

const DashboardRouter = memo(function DashboardRouter() {
  const currentUser = useAppStore(state => state.currentUser);
  const adminPreviewRole = useAppStore(state => state.adminPreviewRole);
  const location = useLocation();
  const role = currentUser?.role;

  if (!role) return null;

  if (currentUser?.isBlocked) {
    return <BlockedScreen />;
  }

  const safePreviewRole = resolveSafeAdminPreviewRole(currentUser, adminPreviewRole);
  const isPreview = isAdminPreviewActive(currentUser, safePreviewRole);
  const effectiveRenderRole =
    isPreview && safePreviewRole === 'tutor'
      ? 'tutor'
      : isPreview && (safePreviewRole === 'student' || safePreviewRole === 'guardian')
      ? 'student'
      : role;

  const roleTitle = isPreview
    ? `Admin Preview (${getAdminPreviewLabel(safePreviewRole)}) | EduTrack Bangladesh`
    : role === 'admin'
    ? 'Admin Dashboard | EduTrack Bangladesh'
    : role === 'tutor'
    ? 'Tutor Dashboard | EduTrack Bangladesh'
    : 'Student & Guardian Dashboard | EduTrack Bangladesh';

  return (
    <AppErrorBoundary
      level="dashboard"
      sectionName={`${effectiveRenderRole} Dashboard`}
      resetKey={`${location.pathname}:${safePreviewRole}`}
    >
      <SEOHead
        title={roleTitle}
        description="Private account dashboard for managing EduTrack Bangladesh tutoring sessions, requests, and profiles."
        noindex
      />
      <Suspense fallback={<DashboardLoading />}>
        {(() => {
          switch (effectiveRenderRole) {
            case 'admin':
              return <AdminDashboard />;
            case 'tutor':
              return <TutorDashboard />;
            case 'student':
              return <StudentDashboard />;
            default:
              return <div className="p-8">Role not recognized</div>;
          }
        })()}
      </Suspense>
    </AppErrorBoundary>
  );
})

export default DashboardRouter;

