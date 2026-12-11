import React from 'react';
import { Link } from 'react-router-dom';
import {
  Heart,
  Calendar,
  MessageSquare,
  Briefcase,
  Lock,
  LogIn,
  UserPlus,
  X,
  ShieldCheck,
} from 'lucide-react';
import ModalPortal from './ModalPortal';

export type GuestProtectedAction =
  | 'favorite'
  | 'booking'
  | 'message'
  | 'apply'
  | 'general';

interface GuestSignInModalProps {
  isOpen: boolean;
  onClose: () => void;
  action?: GuestProtectedAction;
  redirectTo?: string;
  tutorName?: string;
}

const ACTION_COPY: Record<
  GuestProtectedAction,
  {
    title: string;
    subtitleEn: string;
    subtitleBn: string;
    signupRole?: 'student' | 'tutor';
  }
> = {
  favorite: {
    title: 'Sign in to save your favorite tutors',
    subtitleEn:
      'Create a free account or sign in to shortlist tutors and compare them anytime across your devices.',
    subtitleBn:
      'পছন্দের শিক্ষকদের সংরক্ষণ করতে এবং পরে তুলনা করতে সাইন ইন করুন বা ফ্রি অ্যাকাউন্ট তৈরি করুন।',
    signupRole: 'student',
  },
  booking: {
    title: 'Sign in to request this tutor',
    subtitleEn:
      'Send a structured booking or trial request safely. Tutor contact details and photo unlock automatically once your booking is confirmed.',
    subtitleBn:
      'টিউশন বা ডেমো ক্লাসের অনুরোধ পাঠাতে সাইন ইন করুন। বুকিং নিশ্চিত হলে শিক্ষকের যোগাযোগের তথ্য ও ছবি আনলক হবে।',
    signupRole: 'student',
  },
  message: {
    title: 'Sign in to start a conversation',
    subtitleEn:
      'Sign in to message this verified tutor directly through EduTrack’s secure messaging inbox.',
    subtitleBn:
      'যাচাইকৃত শিক্ষকের সাথে নিরাপদে মেসেজ করতে সাইন ইন করুন।',
    signupRole: 'student',
  },
  apply: {
    title: 'Sign in as a tutor to apply',
    subtitleEn:
      'Sign in or register as a verified tutor to submit your application and rate proposal for this tuition circular.',
    subtitleBn:
      'এই টিউশনে আবেদন করতে শিক্ষক হিসেবে সাইন ইন করুন বা নতুন অ্যাকাউন্ট তৈরি করুন।',
    signupRole: 'tutor',
  },
  general: {
    title: 'Sign in to continue',
    subtitleEn:
      'You can browse verified tutors freely as a guest. Sign in when you are ready to book, message, or save tutors.',
    subtitleBn:
      'অতিথি হিসেবে আপনি শিক্ষকদের প্রোফাইল দেখতে পারবেন। বুকিং, মেসেজ বা শর্টলিস্ট করতে সাইন ইন করুন।',
    signupRole: 'student',
  },
};

export default function GuestSignInModal({
  isOpen,
  onClose,
  action = 'general',
  redirectTo,
  tutorName,
}: GuestSignInModalProps) {
  const copy = ACTION_COPY[action] || ACTION_COPY.general;
  const safeRedirect =
    redirectTo ||
    (typeof window !== 'undefined'
      ? `${window.location.pathname}${window.location.search}`
      : '/');
  const encodedRedirect = encodeURIComponent(safeRedirect);
  const loginUrl = `/login?redirect=${encodedRedirect}`;
  const signupUrl = copy.signupRole
    ? `/signup?role=${copy.signupRole}&redirect=${encodedRedirect}`
    : `/signup?redirect=${encodedRedirect}`;

  const renderIcon = () => {
    switch (action) {
      case 'favorite':
        return <Heart className="w-6 h-6 text-[#0D5BFF] dark:text-blue-400" />;
      case 'booking':
        return <Calendar className="w-6 h-6 text-[#0D5BFF] dark:text-blue-400" />;
      case 'message':
        return <MessageSquare className="w-6 h-6 text-[#0D5BFF] dark:text-blue-400" />;
      case 'apply':
        return <Briefcase className="w-6 h-6 text-[#0D5BFF] dark:text-blue-400" />;
      default:
        return <Lock className="w-6 h-6 text-[#0D5BFF] dark:text-blue-400" />;
    }
  };

  return (
    <ModalPortal
      isOpen={isOpen}
      onClose={onClose}
      level="elevated"
      ariaLabel={copy.title}
    >
      <div className="relative w-full max-w-md rounded-3xl bg-white dark:bg-[#111A2E] border border-slate-200/90 dark:border-slate-800 shadow-2xl p-6 sm:p-7 text-left">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign-in prompt"
          className="absolute top-4 right-4 w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800/60 flex items-center justify-center mb-4">
          {renderIcon()}
        </div>

        <h3 className="text-lg sm:text-xl font-black font-heading text-[#0B132B] dark:text-white tracking-tight pr-8">
          {tutorName && action === 'booking'
            ? `Sign in to request ${tutorName}`
            : copy.title}
        </h3>

        <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {copy.subtitleEn}
        </p>
        <p
          lang="bn"
          className="mt-1.5 font-bn text-xs text-slate-500 dark:text-slate-400 leading-relaxed"
        >
          {copy.subtitleBn}
        </p>

        <div className="mt-5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Verified tutors only • Contact details stay private until confirmed
          </span>
        </div>

        <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
          <Link
            to={loginUrl}
            onClick={onClose}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] rounded-xl bg-[#0D5BFF] hover:bg-blue-700 text-white text-sm font-bold shadow-sm shadow-blue-500/20 transition-colors"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In</span>
          </Link>
          <Link
            to={signupUrl}
            onClick={onClose}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[#0B132B] dark:text-white text-sm font-bold transition-colors"
          >
            <UserPlus className="w-4 h-4" />
            <span>Create Account</span>
          </Link>
        </div>
      </div>
    </ModalPortal>
  );
}
