import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAppStore } from '../store';
import { useShallow } from 'zustand/react/shallow';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { AppErrorBoundary } from '../components/AppErrorBoundary';
import { formatUserFriendlyError } from '../lib/errorMonitoring';
const AIChatWidget = lazyWithRetry(() => import('../components/AIChatWidget'), 'AIChatWidget');
import Logo from '../components/Logo';
import SEOHead from '../components/SEOHead';
import UserAvatar from '../components/UserAvatar';
import AmbientBackground from '../components/AmbientBackground';
import HeroAmbientStage from '../components/HeroAmbientStage';
import GuestSignInModal from '../components/GuestSignInModal';
import ModalPortal from '../components/ModalPortal';
import { prefetchPage } from '../utils/prefetch';
import { useBackHandler } from '../utils/mobileWebView';
import {
  sanitizeTutorProfileForViewer,
  anonymizeReviewerName,
  redactPublicFreeText,
  sanitizeLegacyReviewRecord,
} from '../../shared/tutorPrivacy';
import {
  filterPublicTutors,
  formatInstitutionWithLocation,
  formatTeachingModeLabel,
  formatTutorClassesRange,
  formatTutorSubjectsSummary,
  isTutorEligibleForHome,
  isTutorVerified,
} from '../../shared/tutorListing';
import { 
  ShieldCheck, 
  Users, 
  BookOpen, 
  Star, 
  MapPin, 
  Shield, 
  CheckCircle, 
  ArrowRight,
  Award,
  Search,
  ExternalLink,
  Heart,
  ChevronDown,
  ChevronUp,
  Quote,
  HelpCircle,
  Check,
  Settings,
  Edit3,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Save,
  X,
  Loader2,
  Eye,
  EyeOff,
  Smartphone,
  Download,
  GraduationCap,
  Building2,
  Calendar,
  UserPlus,
  Layers,
  Monitor,
  AlertCircle,
  RefreshCw
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { BANGLADESH_DISTRICTS } from '../data/bangladeshData';

export default function Home() {
  const [realTutors, setRealTutors] = React.useState<any[]>(() => {
    try {
      const cached = localStorage.getItem('edutrack_cached_home_tutors');
      if (!cached) return [];
      const parsed = JSON.parse(cached);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .map((item: any) => (item && item.tutor && !item.role ? item.tutor : item))
        .map((t: any) => sanitizeTutorProfileForViewer(t, null, []).tutor)
        .filter((t: any) => Boolean(t && isTutorEligibleForHome(t)));
    } catch {
      return [];
    }
  });
  const [tutorsLoading, setTutorsLoading] = React.useState<boolean>(() => realTutors.length === 0);
  const [tutorsError, setTutorsError] = React.useState<string | null>(null);
  const location = useLocation();

  React.useEffect(() => {
    try {
      const params = new URLSearchParams(location.search);
      const qSearch = params.get('search');
      const qDistrict = params.get('district');
      const qSubject = params.get('subject');
      const qClass = params.get('class');
      if (qSearch !== null) setSearchQuery(qSearch);
      if (qDistrict) setSelectedDistrict(qDistrict);
      if (qSubject) setSelectedSubject(qSubject);
      if (qClass) setSelectedClass(qClass);
    } catch {
      // ignore invalid URL params
    }
    if (location.hash) {
      const element = document.getElementById(location.hash.substring(1));
      if (element) {
        const timer = setTimeout(() => {
          element.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 150);
        return () => clearTimeout(timer);
      }
    }
  }, [location]);

  const { currentUser, updateUser, androidAppLink } = useAppStore(
    useShallow((s) => ({
      currentUser: s.currentUser,
      updateUser: s.updateUser,
      androidAppLink: s.androidAppLink,
    }))
  );

  const fetchTutors = React.useCallback(async () => {
    setTutorsLoading(true);
    setTutorsError(null);
    try {
      const response = await fetch('/api/public/tutors?limit=120', {
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        throw new Error(`Public tutors endpoint returned ${response.status}`);
      }
      const payload = await response.json();
      const rawList: Record<string, any>[] = Array.isArray(payload?.tutors) ? payload.tutors : [];

      const fetched = rawList
        .map((raw) => {
          const { tutor: safeTutor } = sanitizeTutorProfileForViewer(raw, null, []);
          return safeTutor;
        })
        .filter((t): t is NonNullable<typeof t> => Boolean(t && isTutorEligibleForHome(t)));

      fetched.sort((a, b) => {
        const scoreA =
          (a.hasProfilePhoto ? 4 : 0) +
          (Array.isArray(a.subjects) && a.subjects.length > 0 ? 2 : 0) +
          (Number(a.rating) || 0);
        const scoreB =
          (b.hasProfilePhoto ? 4 : 0) +
          (Array.isArray(b.subjects) && b.subjects.length > 0 ? 2 : 0) +
          (Number(b.rating) || 0);
        if (scoreB !== scoreA) return scoreB - scoreA;
        return String(a.name || '').localeCompare(String(b.name || ''));
      });

      setRealTutors(fetched);
      try {
        localStorage.setItem('edutrack_cached_home_tutors', JSON.stringify(fetched));
      } catch {}
    } catch (error: any) {
      // Never surface permission-denied errors to guests; show calm notice only if no tutors are cached
      const errMsg = String(error?.message || '').toLowerCase();
      if (!errMsg.includes('permission') && !errMsg.includes('missing or insufficient')) {
        setTutorsError('Unable to refresh the verified tutors list right now. Please try again in a moment.');
      }
    } finally {
      setTutorsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    fetchTutors();
  }, [fetchTutors]);

  const [searchQuery, setSearchQuery] = React.useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('search') || '';
    } catch {
      return '';
    }
  });
  const [selectedSubject, setSelectedSubject] = React.useState('All');
  const [selectedClass, setSelectedClass] = React.useState('All');
  const [selectedDistrict, setSelectedDistrict] = React.useState('All');
  const [selectedMode, setSelectedMode] = React.useState('All');
  const [selectedCurriculum, setSelectedCurriculum] = React.useState('All');
  const [selectedMaxBudget, setSelectedMaxBudget] = React.useState('All');
  const [onlyAvailableToday, setOnlyAvailableToday] = React.useState(false);
  const [selectedTags, setSelectedTags] = React.useState<string[]>([]);
  const [showFavoritesOnly, setShowFavoritesOnly] = React.useState(false);
  const [showAllTutors, setShowAllTutors] = React.useState(false);
  const [visibleTutorsLimit, setVisibleTutorsLimit] = React.useState(18);
  const [howItWorksRole, setHowItWorksRole] = React.useState<'student' | 'tutor'>('student');
  const heroSectionRef = React.useRef<HTMLElement | null>(null);

  const [guestSignInOpen, setGuestSignInOpen] = React.useState(false);

  const [localFavorites] = React.useState<string[]>([]);

  const toggleFavorite = async (tutorId: string) => {
    if (!currentUser) {
      setGuestSignInOpen(true);
      return;
    }
    const currentSaved = currentUser.savedTutors || [];
    const isFav = currentSaved.includes(tutorId);
    const newSaved = isFav 
      ? currentSaved.filter(id => id !== tutorId)
      : [...currentSaved, tutorId];
    await updateUser(currentUser.id, { savedTutors: newSaved });
  };

  // Unified list of available tutors (Firestore Real)
  const [showDownloadPopup, setShowDownloadPopup] = React.useState(false);

  React.useEffect(() => {
    const dismissed = localStorage.getItem('edutrack_app_download_dismissed');
    if (!dismissed) {
      const timer = setTimeout(() => {
        setShowDownloadPopup(true);
      }, 15000);
      return () => clearTimeout(timer);
    }
  }, []);

  const handleDismissPopup = () => {
    localStorage.setItem('edutrack_app_download_dismissed', 'true');
    setShowDownloadPopup(false);
  };

  useBackHandler(showDownloadPopup, handleDismissPopup, 'home-download-popup');

  const logDownloadAttempt = async (source: string) => {
    try {
      const { doc, setDoc } = await import('firebase/firestore');
      const { db } = await import('../lib/firebase');
      const attemptId = `dl_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      
      const payload = {
        id: attemptId,
        timestamp: new Date().toISOString(),
        platform: 'android',
        source,
        userId: currentUser?.id || null,
        userEmail: currentUser?.email || null,
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : null
      };

      try {
        await setDoc(doc(db, 'download_attempts', attemptId), payload);
      } catch (error) {
        const errInfo = {
          error: error instanceof Error ? error.message : String(error),
          authInfo: {
            userId: currentUser?.id || null,
            email: currentUser?.email || null,
          },
          operationType: 'create',
          path: `download_attempts/${attemptId}`
        };
        console.error('Firestore Error: ', JSON.stringify(errInfo));
        throw new Error(JSON.stringify(errInfo));
      }
    } catch (error) {
      console.error('Error logging download attempt:', error);
    }
  };

  const allTutors = React.useMemo(() => {
    return realTutors;
  }, [realTutors]);

  // Non-blocking deferred search query for instant 60fps typing responsiveness
  const deferredSearchQuery = React.useDeferredValue(searchQuery);

  // Compute live search filter results
  const filteredTutors = React.useMemo(() => {
    const favoriteIds = currentUser?.savedTutors || localFavorites;
    return filterPublicTutors(allTutors, {
      searchQuery: deferredSearchQuery,
      subject: selectedSubject,
      studentClass: selectedClass,
      district: selectedDistrict,
      mode: selectedMode,
      curriculum: selectedCurriculum,
      maxBudget: selectedMaxBudget,
      onlyAvailableToday,
      tags: selectedTags,
      favoriteIds,
      favoritesOnly: showFavoritesOnly,
    });
  }, [allTutors, deferredSearchQuery, selectedSubject, selectedClass, selectedTags, selectedDistrict, selectedMode, selectedCurriculum, selectedMaxBudget, onlyAvailableToday, showFavoritesOnly, currentUser?.savedTutors, localFavorites]);

  const hasActiveFilter =
    searchQuery.trim() !== '' ||
    selectedSubject !== 'All' ||
    selectedClass !== 'All' ||
    selectedDistrict !== 'All' ||
    selectedMode !== 'All' ||
    selectedCurriculum !== 'All' ||
    selectedMaxBudget !== 'All' ||
    onlyAvailableToday ||
    selectedTags.length > 0 ||
    showFavoritesOnly;

  const resetAllFilters = React.useCallback(() => {
    setSearchQuery('');
    setSelectedSubject('All');
    setSelectedClass('All');
    setSelectedDistrict('All');
    setSelectedMode('All');
    setSelectedCurriculum('All');
    setSelectedMaxBudget('All');
    setOnlyAvailableToday(false);
    setSelectedTags([]);
    setShowFavoritesOnly(false);
  }, []);

  React.useEffect(() => {
    setVisibleTutorsLimit(18);
  }, [deferredSearchQuery, selectedSubject, selectedClass, selectedDistrict, selectedMode, selectedCurriculum, selectedMaxBudget, onlyAvailableToday, selectedTags, showFavoritesOnly, showAllTutors]);

  const displayedTutors = React.useMemo(() => {
    if (hasActiveFilter || showAllTutors) {
      return filteredTutors.slice(0, visibleTutorsLimit);
    }
    return filteredTutors.slice(0, 6);
  }, [filteredTutors, hasActiveFilter, showAllTutors, visibleTutorsLimit]);

  const hasMoreTutorsToLoad = (hasActiveFilter || showAllTutors) && filteredTutors.length > displayedTutors.length;

  const handleSearchTrigger = () => {
    const el = document.getElementById('tutor-results');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  return (
    <div id="top" className="relative min-h-screen bg-transparent text-[#0B132B] dark:text-slate-100 font-sans selection:bg-[#0D5BFF] selection:text-white">
      <AmbientBackground />
      <SEOHead
        title="EduTrack Bangladesh | Verified Home & Online Tutors — যাচাইকৃত গৃহশিক্ষক খুঁজুন"
        description="Find admin-verified home and online tutors in Dhaka, Chattogram, Sylhet, Rajshahi, Khulna, and all 64 districts of Bangladesh for Bangla Medium, English Medium, SSC, HSC, and Admission coaching."
        keywords="home tutor bd, verified tutor dhaka, home tutor chattogram, tuition platform bangladesh, find tutor bangladesh, online tutor bangladesh, ssc hsc tutor, english medium tutor, গৃহশিক্ষক খুঁজুন, বাসায় পড়ানোর শিক্ষক"
        canonicalUrl="https://edutrackbd.vercel.app/"
        ogType="website"
      />

      {/* Hero + Search + Verified Tutors Unified Showcase */}
      <section
        ref={heroSectionRef}
        className="relative z-10 pt-8 sm:pt-12 pb-16 sm:pb-24 overflow-hidden bg-transparent"
      >
        <HeroAmbientStage containerRef={heroSectionRef} />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          {/* Top Two-Column Hero Row */}
          <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Left Column: Headline & Primary Actions */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6"
            >
              {/* LIVE IN BANGLADESH Badge */}
              <div className="inline-flex items-center gap-2 bg-white/80 dark:bg-[#111A2E]/80 backdrop-blur-md px-3.5 py-1.5 rounded-full border border-blue-200/80 dark:border-blue-500/30 shadow-[0_4px_16px_-6px_rgba(13,91,255,0.2)] mb-5">
                <MapPin className="w-3.5 h-3.5 text-[#0D5BFF] dark:text-blue-400" />
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#0D5BFF] dark:text-blue-300">
                  Live in Bangladesh
                </span>
              </div>

              {/* Headline matching Reference Screenshot */}
              <h1 className="text-3xl sm:text-5xl lg:text-[3.35rem] font-black font-heading text-[#0B132B] dark:text-white leading-[1.12] tracking-tight mb-5">
                <span className="block">Trusted Home Tutoring in</span>
                <span className="relative inline-block text-[#0D5BFF] italic mt-1">
                  Bangladesh
                  <svg
                    className="w-40 sm:w-56 h-3 text-[#0D5BFF]/40 mt-0.5"
                    viewBox="0 0 220 12"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    aria-hidden="true"
                  >
                    <path
                      d="M3 9C65 3.5 148 2.5 217 6.5"
                      stroke="currentColor"
                      strokeWidth="4.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
              </h1>

              {/* Subtitle matching Reference Screenshot */}
              <p
                lang="bn"
                className="font-bn text-sm sm:text-base font-semibold text-[#0D5BFF] dark:text-blue-400 leading-[1.65] mb-2.5 max-w-xl"
              >
                আপনার সন্তানের জন্য উপযুক্ত ও যাচাইকৃত গৃহশিক্ষক খুঁজুন সহজেই।
              </p>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed mb-8 max-w-xl font-normal">
                A secure and reliable platform to find verified tutors for your child&apos;s academic success. With real-time tracking, verified educators, and hassle-free booking — get quality education at home, on your terms.
              </p>

              {/* Primary CTA Buttons */}
              <div className="flex flex-wrap items-center gap-3.5 sm:gap-4">
                <Link
                  to={currentUser?.role === 'student' ? '/dashboard/search' : '/#find-tutors'}
                  onClick={(e) => {
                    if (currentUser?.role !== 'student') {
                      e.preventDefault();
                      const el = document.getElementById('find-tutors');
                      if (el) el.scrollIntoView({ behavior: 'smooth' });
                    }
                  }}
                  className="inline-flex items-center justify-center gap-2.5 px-6 sm:px-7 py-3.5 sm:py-4 rounded-xl bg-gradient-to-r from-[#0D5BFF] to-[#2563EB] hover:from-[#0B4FE0] hover:to-[#1D4ED8] text-white font-bold text-sm sm:text-base shadow-[0_12px_28px_-10px_rgba(13,91,255,0.62)] hover:shadow-[0_16px_34px_-10px_rgba(13,91,255,0.72)] hover:-translate-y-0.5 transition-all duration-200 active:scale-[0.98] cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                  <span>Find a Tutor</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>

                <Link
                  to={currentUser?.role === 'tutor' ? '/dashboard' : '/signup?role=tutor'}
                  onMouseEnter={() => prefetchPage('Signup')}
                  onFocus={() => prefetchPage('Signup')}
                  className="inline-flex items-center justify-center gap-2.5 px-6 sm:px-7 py-3.5 sm:py-4 rounded-xl bg-white/85 dark:bg-[#111A2E]/85 backdrop-blur-md hover:bg-white dark:hover:bg-[#182647] text-[#0B132B] dark:text-white border border-blue-200/90 dark:border-blue-400/30 hover:border-[#0D5BFF] dark:hover:border-blue-400/60 shadow-[0_8px_22px_-12px_rgba(11,19,43,0.16)] font-bold text-sm sm:text-base hover:-translate-y-0.5 transition-all duration-200 active:scale-[0.98] cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Join as a Tutor</span>
                </Link>
              </div>
            </motion.div>

            {/* Right Column: Feature Showcase Panel */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.48, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6"
            >
              <div className="relative royal-surface rounded-[2rem] p-6 sm:p-8 overflow-hidden shadow-[0_24px_60px_-24px_rgba(13,91,255,0.22)] dark:shadow-[0_28px_70px_-24px_rgba(2,6,23,0.85)]">
                {/* Top-right subtle blue corner accent */}
                <div className="absolute -top-6 -right-6 w-20 h-14 bg-[#0D5BFF] rotate-[28deg] rounded-lg pointer-events-none" />

                {/* Bottom-left diagonal line pattern accent */}
                <div
                  aria-hidden="true"
                  className="hidden sm:block absolute left-0 bottom-4 w-12 h-36 opacity-25 dark:opacity-15 pointer-events-none"
                  style={{
                    backgroundImage: 'repeating-linear-gradient(-45deg, #0B132B, #0B132B 1.5px, transparent 1.5px, transparent 6px)',
                  }}
                />

                <div className="grid sm:grid-cols-12 gap-6 sm:gap-7 items-center relative z-10">
                  {/* Left Sub-panel: EDUTRACK BANGLADESH Typography */}
                  <div className="sm:col-span-5 sm:pl-3">
                    <div className="flex items-center gap-2.5 mb-5">
                      <svg
                        className="w-6 h-6 text-[#0D5BFF] shrink-0"
                        viewBox="0 0 28 24"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path
                          d="M2 8L7.5 3L14 9L20.5 3L26 8"
                          stroke="currentColor"
                          strokeWidth="2.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <path
                          d="M2 16L7.5 11L14 17L20.5 11L26 16"
                          stroke="currentColor"
                          strokeWidth="2.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span className="text-[10px] font-black uppercase tracking-[0.15em] text-[#0B132B] dark:text-slate-200">
                        EduTrack Bangladesh
                      </span>
                    </div>

                    <div className="font-heading tracking-tight leading-[1.08] space-y-0.5">
                      <div className="text-2xl sm:text-[1.7rem] font-black italic text-[#0B132B] dark:text-white uppercase">
                        Science,
                      </div>
                      <div className="text-2xl sm:text-[1.7rem] font-black italic text-[#0D5BFF] uppercase">
                        Commerce,
                      </div>
                      <div className="text-2xl sm:text-[1.7rem] font-black italic text-[#0B132B] dark:text-white uppercase">
                        And Arts
                      </div>
                      <div className="pt-1 text-xl sm:text-2xl font-extrabold text-slate-700 dark:text-slate-300 uppercase">
                        Any Tutor,
                      </div>
                      <div className="text-xl sm:text-2xl font-extrabold text-slate-700 dark:text-slate-300 uppercase">
                        Any Time
                      </div>
                    </div>
                  </div>

                  {/* Right Sub-panel: Core Platform Capabilities */}
                  <div className="sm:col-span-7 sm:border-l border-slate-200/80 dark:border-slate-800 sm:pl-6 space-y-5">
                    <div className="flex items-start gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/50 flex items-center justify-center text-[#0D5BFF] shrink-0 mt-0.5">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-sm sm:text-base font-bold text-[#0B132B] dark:text-white leading-snug">
                          Verified Tutors
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mt-0.5">
                          Admin-verified and qualified educators.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/50 flex items-center justify-center text-[#0D5BFF] shrink-0 mt-0.5">
                        <Calendar className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-sm sm:text-base font-bold text-[#0B132B] dark:text-white leading-snug">
                          Secure Booking
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mt-0.5">
                          Easy, transparent, and hassle-free scheduling.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/50 flex items-center justify-center text-[#0D5BFF] shrink-0 mt-0.5">
                        <MapPin className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-sm sm:text-base font-bold text-[#0B132B] dark:text-white leading-snug">
                          Live Tracking
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mt-0.5">
                          Real-time GPS tracking for a safer tutoring experience.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>

          {/* Tutor Search Card */}
          <div id="find-tutors" className="mt-10 sm:mt-12 scroll-mt-24">
            <div className="royal-surface rounded-[1.75rem] shadow-[0_22px_55px_-24px_rgba(13,91,255,0.20)] dark:shadow-[0_24px_60px_-24px_rgba(2,6,23,0.8)] p-5 sm:p-7">
              {/* Top row: Title + Subtitle + Optional Keyword & Favorites */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800/80">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                  <div className="flex items-center gap-2.5">
                    <Search className="w-5 h-5 text-[#0D5BFF] shrink-0" />
                    <h2 className="text-lg sm:text-xl font-extrabold font-heading text-[#0B132B] dark:text-white">
                      Find the Right Tutor
                    </h2>
                  </div>
                  <span className="hidden sm:inline-block h-4 w-px bg-slate-200 dark:bg-slate-700" />
                  <div className="space-y-0.5">
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                      Search by subject, class, location, and mode to get started.
                    </p>
                    <p
                      lang="bn"
                      className="font-bn text-xs text-slate-600 dark:text-slate-300 leading-[1.65]"
                    >
                      বিষয়, শ্রেণি ও এলাকা অনুযায়ী শিক্ষক খুঁজুন।
                    </p>
                  </div>
                </div>

                {/* Keyword Input & Favorites Filter */}
                <div className="flex items-center gap-2.5 w-full lg:w-auto">
                  <div className="relative flex-1 lg:w-64">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Name, university, or area..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="edutrack-field w-full min-h-[44px] pl-9 pr-9 py-2 text-xs sm:text-sm font-medium rounded-xl"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[32px] min-h-[32px] flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer rounded-lg"
                        title="Clear search"
                        aria-label="Clear search"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowFavoritesOnly(!showFavoritesOnly)}
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                      showFavoritesOnly
                        ? 'bg-rose-500 text-white border-rose-500'
                        : 'bg-slate-50 dark:bg-[#0B132B] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-rose-400 hover:text-rose-500'
                    }`}
                    title="Filter Saved Tutors"
                    aria-pressed={showFavoritesOnly}
                  >
                    <Heart className={`w-3.5 h-3.5 ${showFavoritesOnly ? 'fill-white text-white' : 'text-rose-500'}`} />
                    <span className="hidden sm:inline">Saved</span>
                  </button>
                </div>
              </div>

              {/* Filter Dropdowns Row matching Reference Screenshot */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5 pt-5 items-center">
                {/* 1. Subject Select */}
                <div className="lg:col-span-3 relative">
                  <BookOpen className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    aria-label="Filter by Subject"
                    value={selectedSubject}
                    onChange={(e) => setSelectedSubject(e.target.value)}
                    className="w-full pl-10 pr-9 py-3 bg-white dark:bg-[#0B132B] text-xs sm:text-sm font-semibold text-[#0B132B] dark:text-white rounded-xl border border-slate-200 dark:border-slate-700 hover:border-slate-300 focus:border-[#0D5BFF] outline-none appearance-none cursor-pointer transition-colors"
                  >
                    <option value="All">Subject</option>
                    <option value="Mathematics">Mathematics</option>
                    <option value="Higher Math">Higher Math</option>
                    <option value="Physics">Physics</option>
                    <option value="Chemistry">Chemistry</option>
                    <option value="Biology">Biology</option>
                    <option value="English">English</option>
                    <option value="ICT">ICT</option>
                    <option value="Bangla">Bangla</option>
                    <option value="Accounting">Accounting</option>
                    <option value="Economics">Economics</option>
                    <option value="Computer Science">Computer Science</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>

                {/* 2. Class Select */}
                <div className="lg:col-span-2 relative">
                  <Layers className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    aria-label="Filter by Class"
                    value={selectedClass}
                    onChange={(e) => setSelectedClass(e.target.value)}
                    className="w-full pl-10 pr-8 py-3 bg-white dark:bg-[#0B132B] text-xs sm:text-sm font-semibold text-[#0B132B] dark:text-white rounded-xl border border-slate-200 dark:border-slate-700 hover:border-slate-300 focus:border-[#0D5BFF] outline-none appearance-none cursor-pointer transition-colors"
                  >
                    <option value="All">Class</option>
                    <option value="Class 1 - 5">Class 1 - 5</option>
                    <option value="Class 6 - 8">Class 6 - 8</option>
                    <option value="Class 9 - 10">Class 9 - 10 (SSC)</option>
                    <option value="Class 11 - 12">Class 11 - 12 (HSC)</option>
                    <option value="English Medium">O / A Level</option>
                    <option value="Admission">Admission Test</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>

                {/* 3. Location Select */}
                <div className="lg:col-span-2 relative">
                  <MapPin className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    aria-label="Filter by Location"
                    value={selectedDistrict}
                    onChange={(e) => setSelectedDistrict(e.target.value)}
                    className="w-full pl-10 pr-8 py-3 bg-white dark:bg-[#0B132B] text-xs sm:text-sm font-semibold text-[#0B132B] dark:text-white rounded-xl border border-slate-200 dark:border-slate-700 hover:border-slate-300 focus:border-[#0D5BFF] outline-none appearance-none cursor-pointer transition-colors"
                  >
                    <option value="All">Location</option>
                    {BANGLADESH_DISTRICTS.map((dist) => (
                      <option key={dist} value={dist}>{dist}</option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>

                {/* 4. Mode Select */}
                <div className="lg:col-span-3 relative">
                  <Monitor className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    aria-label="Filter by Tutoring Mode"
                    value={selectedMode}
                    onChange={(e) => setSelectedMode(e.target.value)}
                    className="w-full pl-10 pr-9 py-3 bg-white dark:bg-[#0B132B] text-xs sm:text-sm font-semibold text-[#0B132B] dark:text-white rounded-xl border border-slate-200 dark:border-slate-700 hover:border-slate-300 focus:border-[#0D5BFF] outline-none appearance-none cursor-pointer transition-colors"
                  >
                    <option value="All">Mode (Home / Online)</option>
                    <option value="Home">Home Tutoring</option>
                    <option value="Online">Online Tutoring</option>
                    <option value="Home & Online">Home &amp; Online</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>

                {/* 5. Search Tutors Action Button */}
                <div className="sm:col-span-2 lg:col-span-2">
                  <button
                    type="button"
                    onClick={handleSearchTrigger}
                    className="w-full py-3 px-4 bg-gradient-to-r from-[#0D5BFF] to-[#2563EB] hover:from-[#0B4FE0] hover:to-[#1D4ED8] text-white font-bold text-xs sm:text-sm rounded-xl shadow-[0_8px_22px_-8px_rgba(13,91,255,0.58)] flex items-center justify-center gap-2 transition-all duration-200 active:scale-[0.98] cursor-pointer"
                  >
                    <Search className="w-4 h-4" />
                    <span>Search Tutors</span>
                  </button>
                </div>
              </div>

              {/* Quick Subject Filter Tags & Extended Refinements */}
              <div className="flex flex-wrap items-center gap-2 pt-4 mt-4 border-t border-slate-100 dark:border-slate-800/70">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mr-1">
                  Popular:
                </span>
                {['Mathematics', 'Physics', 'Chemistry', 'Biology', 'English', 'ICT', 'Higher Math', 'Bangla'].map((tag) => {
                  const isSelected = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        if (isSelected) {
                          setSelectedTags(selectedTags.filter(t => t !== tag));
                        } else {
                          setSelectedTags([...selectedTags, tag]);
                        }
                      }}
                      className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#0D5BFF] border-[#0D5BFF] text-white'
                          : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-[#0D5BFF] hover:text-[#0D5BFF]'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}

                <div className="flex flex-wrap items-center gap-2 sm:ml-auto w-full sm:w-auto">
                  <select
                    aria-label="Filter by Curriculum"
                    value={selectedCurriculum}
                    onChange={(e) => setSelectedCurriculum(e.target.value)}
                    className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 outline-none focus:border-[#0D5BFF] cursor-pointer"
                  >
                    <option value="All">All Curriculums</option>
                    <option value="Bangla Medium">NCTB Bangla Medium</option>
                    <option value="English Version">NCTB English Version</option>
                    <option value="English Medium">English Medium (CIE / Edexcel)</option>
                  </select>

                  <select
                    aria-label="Filter by Monthly Salary Range"
                    value={selectedMaxBudget}
                    onChange={(e) => setSelectedMaxBudget(e.target.value)}
                    className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 outline-none focus:border-[#0D5BFF] cursor-pointer"
                  >
                    <option value="All">Any Monthly Salary</option>
                    <option value="5000">Up to ৳5,000/month</option>
                    <option value="8000">Up to ৳8,000/month</option>
                    <option value="12000">Up to ৳12,000/month</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => setOnlyAvailableToday((prev) => !prev)}
                    className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      onlyAvailableToday
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-emerald-500'
                    }`}
                  >
                    Available Now
                  </button>

                  {hasActiveFilter && (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="min-h-[40px] px-2 text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      Reset Filters
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Meet Our Verified Tutors + Safer Platform Section matching Reference Screenshot */}
          <div id="tutor-results" className="mt-12 sm:mt-14 grid lg:grid-cols-12 gap-8 items-start">
            {/* Left / Main Column: Verified Tutors Listing */}
            <div className="lg:col-span-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
                <div>
                  <h2 className="text-xl sm:text-2xl font-extrabold font-heading text-[#0B132B] dark:text-white tracking-tight">
                    Meet Our Verified Tutors
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                    Qualified, verified, and ready to teach at your location or online.
                  </p>
                  <p
                    lang="bn"
                    className="font-bn text-xs text-slate-600 dark:text-slate-300 mt-0.5"
                  >
                    বিষয়, শ্রেণি ও এলাকা অনুযায়ী পছন্দের শিক্ষক খুঁজে নিন।
                  </p>
                </div>

                {filteredTutors.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setShowAllTutors((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#0D5BFF] hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 transition-colors cursor-pointer self-start sm:self-auto tabular-nums"
                  >
                    <span>{showAllTutors ? 'Show Less' : `View More Tutors (${filteredTutors.length})`}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
                {filteredTutors.length <= 6 && filteredTutors.length > 0 && (
                  <Link
                    to={currentUser ? '/dashboard/search' : '/signup'}
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#0D5BFF] hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 transition-colors self-start sm:self-auto"
                  >
                    <span>View More Tutors</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                )}
              </div>

              {tutorsError && displayedTutors.length === 0 && (
                <div className="mb-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white/90 dark:bg-[#111A2E]/90 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-[#0D5BFF] dark:text-blue-400 flex items-center justify-center shrink-0">
                      <AlertCircle className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[#0B132B] dark:text-white">
                        {tutorsError}
                      </p>
                      <p lang="bn" className="font-bn text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                        এই মুহূর্তে শিক্ষকদের তালিকা লোড করা যায়নি। অনুগ্রহ করে পুনরায় চেষ্টা করুন।
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={fetchTutors}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[40px] rounded-xl bg-[#0D5BFF] hover:bg-blue-700 text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Try Again</span>
                  </button>
                </div>
              )}

              {tutorsLoading && displayedTutors.length === 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4" role="status" aria-label="Loading verified tutors">
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="royal-surface rounded-2xl p-4 flex flex-col justify-between gap-3 min-h-[168px]"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start gap-3">
                          <div className="w-12 h-12 rounded-xl edutrack-shimmer shrink-0" />
                          <div className="flex-1 space-y-2 pt-0.5">
                            <div className="h-4 w-3/4 rounded-full edutrack-shimmer" />
                            <div className="h-3 w-1/3 rounded-full edutrack-shimmer opacity-80" />
                          </div>
                        </div>
                        <div className="h-3.5 w-full rounded-full edutrack-shimmer opacity-75" />
                        <div className="h-3 w-2/3 rounded-full edutrack-shimmer opacity-65" />
                      </div>
                      <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
                        <div className="h-3 w-24 rounded-full edutrack-shimmer opacity-75" />
                        <div className="h-3 w-20 rounded-full edutrack-shimmer opacity-65" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : displayedTutors.length === 0 ? (
                tutorsError ? null : (
                  <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-8 sm:p-10 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#0D5BFF] flex items-center justify-center mx-auto mb-3">
                      <Users className="w-6 h-6" />
                    </div>
                    <h3 className="text-base font-bold text-[#0B132B] dark:text-white">
                      No Verified Tutors Match Your Current Filter
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                      Try selecting a different subject, class, or location, or reset the search filters to view available verified educators.
                    </p>
                    <p
                      lang="bn"
                      className="font-bn text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1.5 max-w-md mx-auto leading-[1.65]"
                    >
                      আপনার নির্বাচিত শর্ত অনুযায়ী কোনো শিক্ষক পাওয়া যায়নি। ফিল্টার পরিবর্তন করে আবার চেষ্টা করুন।
                    </p>
                    {hasActiveFilter && (
                      <button
                        type="button"
                        onClick={resetAllFilters}
                        className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0D5BFF] hover:bg-blue-700 text-white text-xs font-bold transition-colors cursor-pointer"
                      >
                        Reset Filters
                      </button>
                    )}
                  </div>
                )
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4 items-stretch">
                    {displayedTutors.map((t) => {
                      const isFavorite = currentUser?.savedTutors?.includes(t.id) || localFavorites.includes(t.id);
                      return (
                        <TutorPreviewCard
                          key={t.id}
                          tutor={t}
                          isFavorite={isFavorite}
                          onToggleFavorite={() => toggleFavorite(t.id)}
                        />
                      );
                    })}
                  </div>
                  {hasMoreTutorsToLoad && (
                    <div className="mt-5 flex justify-center">
                      <button
                        type="button"
                        onClick={() => setVisibleTutorsLimit((prev) => prev + 18)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white dark:bg-[#111A2E] border border-slate-200 dark:border-slate-700 hover:border-[#0D5BFF] text-xs sm:text-sm font-bold text-[#0B132B] dark:text-white hover:text-[#0D5BFF] transition-colors cursor-pointer shadow-2xs"
                      >
                        <span>Load More Tutors ({filteredTutors.length - displayedTutors.length} remaining)</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Right Column: A Safer & More Trusted Tutoring Platform Card */}
            <div className="lg:col-span-4 lg:mt-2">
              <div className="bg-[#EEF4FF] dark:bg-[#13203B] rounded-[1.75rem] border border-blue-200/70 dark:border-blue-900/50 p-6 sm:p-7 shadow-xs">
                <div className="flex items-start gap-3.5 mb-4">
                  <div className="w-11 h-11 rounded-2xl bg-white dark:bg-[#0B132B] border border-blue-200/60 dark:border-blue-800 flex items-center justify-center text-[#0D5BFF] shrink-0 shadow-2xs">
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <h3 className="text-base sm:text-lg font-extrabold font-heading text-[#0B132B] dark:text-white leading-snug pt-0.5">
                    A Safer &amp; More Trusted Tutoring Platform
                  </h3>
                </div>

                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed mb-5">
                  Every tutor is verified with at least one valid identity document (National ID or University/College ID), backed by real-time location tracking and secure booking.
                </p>

                <div className="space-y-2.5 pt-4 border-t border-blue-200/60 dark:border-blue-900/50">
                  <div className="flex items-center gap-2.5 text-xs font-semibold text-[#0B132B] dark:text-slate-200">
                    <CheckCircle className="w-4 h-4 text-[#0D5BFF] shrink-0" />
                    <span>Verified via NID or Univ. / College ID</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-xs font-semibold text-[#0B132B] dark:text-slate-200">
                    <CheckCircle className="w-4 h-4 text-[#0D5BFF] shrink-0" />
                    <span>Live GPS Tracking During Active Sessions</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-xs font-semibold text-[#0B132B] dark:text-slate-200">
                    <CheckCircle className="w-4 h-4 text-[#0D5BFF] shrink-0" />
                    <span>Digital Class Logs &amp; Secure Billing</span>
                  </div>
                </div>

                <p
                  lang="bn"
                  className="font-bn text-xs font-semibold text-[#0D5BFF] dark:text-blue-400 pt-3.5 mt-4 border-t border-blue-200/60 dark:border-blue-900/50 leading-[1.65]"
                >
                  যাচাইকৃত শিক্ষক ও নিরাপদ যোগাযোগের মাধ্যমে নিশ্চিত মানসম্মত শিক্ষা।
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Detailed Features - Horizontal Alternating */}
      <section className="relative z-10 py-16 sm:py-24 bg-transparent border-t border-slate-200/45 dark:border-slate-800/50 overflow-hidden transition-colors duration-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Row 1 - GPS */}
          <div className="flex flex-col lg:flex-row items-center gap-12 lg:gap-16 mb-16 sm:mb-24">
            <motion.div 
              initial={{ opacity: 0, x: -30 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              className="lg:w-1/2"
            >
              <div className="inline-block p-3.5 bg-rose-50 dark:bg-rose-950/30 rounded-2xl mb-6 border border-rose-100 dark:border-rose-900/40">
                <MapPin className="w-8 h-8 text-rose-500" />
              </div>
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black font-heading text-[#0B132B] dark:text-white uppercase mb-5 leading-[1.02] italic">
                Real-Time <span className="text-rose-500">Security</span> <br /> In Your Pocket
              </h2>
              <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 font-medium mb-3 leading-relaxed max-w-lg">
                Never wonder where the tutor is. Our platform integrates real-time GPS tracking, allowing parents to monitor arrival, session duration, and departure directly from the dashboard.
              </p>
              <p
                lang="bn"
                className="font-bn text-sm font-medium text-slate-700 dark:text-slate-300 mb-7 max-w-lg leading-[1.7]"
              >
                শিক্ষকের আগমন ও ক্লাসের সময় সরাসরি ড্যাশবোর্ড থেকে ট্র্যাক করুন।
              </p>
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3 sm:gap-4">
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80">
                  <div className="text-xl font-black text-[#0B132B] dark:text-white">Live Map</div>
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mt-0.5">Active during transit</p>
                </div>
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80">
                  <div className="text-xl font-black text-[#0B132B] dark:text-white">Geo-Fencing</div>
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mt-0.5">Auto session logs</p>
                </div>
              </div>
            </motion.div>
            
            <motion.div 
              initial={{ opacity: 0, x: 30 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              className="lg:w-1/2 w-full relative"
            >
              <div className="absolute inset-0 bg-rose-500/10 blur-[100px] rounded-full"></div>
              <div className="relative bg-[#0B132B] p-6 sm:p-8 rounded-2xl sm:rounded-3xl shadow-xl border border-slate-800 overflow-hidden">
                 <div className="space-y-5">
                    <div className="flex items-center space-x-4 bg-white/5 p-4 rounded-2xl border border-white/10">
                       <div className="w-12 h-12 bg-rose-500 rounded-2xl flex items-center justify-center shrink-0">
                          <MapPin className="w-6 h-6 text-white" />
                       </div>
                       <div>
                          <div className="text-white font-black uppercase text-xs tracking-widest">Tutor Location</div>
                          <div className="text-slate-300 text-xs font-semibold mt-0.5">Active route &amp; arrival updates shared securely</div>
                       </div>
                    </div>
                    <div className="h-44 bg-white/5 rounded-2xl border border-white/10 flex flex-col items-center justify-center gap-1.5 text-slate-300 font-semibold text-xs">
                       <span className="uppercase tracking-[0.2em] text-slate-400 text-[10px] font-black">Live Map View</span>
                       <span lang="bn" className="font-bn text-xs text-slate-400">শুধুমাত্র নির্ধারিত অভিভাবকের সাথে শেয়ার করা হয়</span>
                    </div>
                 </div>
              </div>
            </motion.div>
          </div>

          {/* Row 2 - Verification */}
          <div className="flex flex-col lg:flex-row-reverse items-center gap-12 lg:gap-16">
            <motion.div 
              initial={{ opacity: 0, x: 30 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              className="lg:w-1/2"
            >
              <div className="inline-block p-3.5 bg-emerald-50 dark:bg-emerald-950/30 rounded-2xl mb-6 border border-emerald-100 dark:border-emerald-900/40">
                <ShieldCheck className="w-8 h-8 text-emerald-500" />
              </div>
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black font-heading text-[#0B132B] dark:text-white uppercase mb-5 leading-[1.02] italic">
                Verified &amp; <span className="text-emerald-500">Trusted</span> <br /> Educators
              </h2>
              <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 font-medium mb-3 leading-relaxed max-w-lg">
                Every tutor undergoes manual identity review using any ONE valid document — either their National ID (NID) or University/College Student ID — before joining the directory.
              </p>
              <p
                lang="bn"
                className="font-bn text-sm font-medium text-slate-700 dark:text-slate-300 mb-7 max-w-lg leading-[1.7]"
              >
                জাতীয় পরিচয়পত্র (NID) অথবা বিশ্ববিদ্যালয়/কলেজের আইডি কার্ড যাচাইকৃত নির্ভরযোগ্য শিক্ষক।
              </p>
              <div className="space-y-3">
                {["National ID or University ID Audit", "One-Document Quick Verification", "Educator Credentials Checked"].map(t => (
                  <div key={t} className="flex items-center space-x-3 text-[#0B132B] dark:text-slate-200 font-bold text-xs sm:text-sm tracking-wide">
                     <CheckCircle className="w-5 h-5 text-emerald-500 shrink-0" />
                     <span>{t}</span>
                  </div>
                ))}
              </div>
            </motion.div>

            <motion.div 
              initial={{ opacity: 0, x: -30 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              className="lg:w-1/2 w-full relative"
            >
              <div className="absolute inset-0 bg-emerald-500/10 blur-[100px] rounded-full"></div>
              <div className="relative royal-surface p-6 sm:p-8 rounded-2xl sm:rounded-3xl shadow-[0_22px_55px_-22px_rgba(13,91,255,0.18)] dark:shadow-[0_24px_60px_-20px_rgba(2,6,23,0.82)] transition-colors">
                 <div className="flex items-center space-x-5 mb-6 pb-6 border-b border-slate-100 dark:border-slate-800/80">
                    <div className="w-16 h-16 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60 rounded-2xl flex items-center justify-center shrink-0">
                       <ShieldCheck className="w-8 h-8 text-emerald-500" />
                    </div>
                    <div>
                       <p className="text-sm font-extrabold text-[#0B132B] dark:text-white">Identity Verification Complete</p>
                       <p lang="bn" className="font-bn text-xs text-slate-600 dark:text-slate-300 mt-0.5">যাচাইকৃত পরিচয়পত্র ও প্রোফাইল</p>
                    </div>
                 </div>
                 <div className="space-y-3.5">
                    <div className="flex justify-between items-center bg-emerald-50 dark:bg-emerald-950/25 p-4 rounded-2xl border border-emerald-200/70 dark:border-emerald-900/40">
                       <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">Identity Document (NID / Univ. ID)</span>
                       <span className="text-[11px] font-black text-white bg-emerald-600 px-3 py-1 rounded-lg uppercase tracking-wider">Verified</span>
                    </div>
                    <div className="flex justify-between items-center bg-blue-50 dark:bg-blue-950/25 p-4 rounded-2xl border border-blue-200/70 dark:border-blue-900/40">
                       <span className="text-xs font-bold text-blue-800 dark:text-blue-300">Tutor Profile Review</span>
                       <span className="text-[11px] font-black text-white bg-[#0D5BFF] px-3 py-1 rounded-lg uppercase tracking-wider">Approved</span>
                    </div>
                 </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Trust & Safety Section - Visible Grid Style */}
      <section id="safety" className="relative z-10 py-16 sm:py-20 bg-transparent border-y border-slate-200/45 dark:border-slate-800/50 transition-colors duration-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-sm font-black text-[#0D5BFF] uppercase tracking-[0.3em] mb-3">Safety First</h2>
            <h3 className="text-3xl sm:text-4xl lg:text-5xl font-black font-heading text-[#0B132B] dark:text-white uppercase italic">
              Security You Can <span className="text-[#0D5BFF]">Trust</span>
            </h3>
            <p
              lang="bn"
              className="font-bn text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 mt-3 max-w-2xl mx-auto leading-[1.7]"
            >
              জাতীয় পরিচয়পত্র (NID) অথবা বিশ্ববিদ্যালয়/কলেজ আইডি কার্ড যাচাইকৃত শিক্ষক এবং নিরাপদ হোম টিউশনের জন্য লাইভ জিপিএস ট্র্যাকিং।
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6 lg:gap-8">
            <TrustCard 
              icon={<Shield className="w-8 h-8" />}
              title="Identity Verification"
              description="Every tutor submits any ONE valid document — either a National ID (NID) or University/College Student ID — reviewed manually by our team."
              bnDesc="এনআইডি অথবা বিশ্ববিদ্যালয়/কলেজ আইডি কার্ড যাচাই করে শিক্ষকদের প্রোফাইল অনুমোদন করা হয়।"
            />
            <TrustCard 
              icon={<MapPin className="w-8 h-8" />}
              title="Live GPS Tracking"
              description="Parents can track the tutor's live location during active transit via their dashboard to ensure safety and punctuality."
              bnDesc="অভিভাবকেরা ড্যাশবোর্ড থেকে সেশনের সময় শিক্ষকের লাইভ অবস্থান দেখতে পারেন।"
            />
            <TrustCard 
              icon={<Award className="w-8 h-8" />}
              title="Verified Qualifications"
              description="Institutional backgrounds, teaching subjects, and guardian ratings remain clear and transparent on every educator profile."
              bnDesc="শিক্ষকের শিক্ষাপ্রতিষ্ঠান, বিষয়ভিত্তিক দক্ষতা ও অভিভাবকদের রিভিউ প্রোফাইলে স্পষ্টভাবে থাকে।"
            />
          </div>
        </div>
      </section>

      {/* How it Works - Dual Journey Step Layout */}
      <section id="how-it-works" className="relative z-10 py-16 sm:py-24 bg-transparent border-b border-slate-200/45 dark:border-slate-800/45 transition-colors duration-300 scroll-mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between mb-12 gap-6">
            <div className="max-w-xl">
              <h2 className="text-sm font-black text-[#0D5BFF] uppercase tracking-[0.3em] mb-3">The Process</h2>
              <h3 className="text-3xl sm:text-4xl lg:text-5xl font-black font-heading text-[#0B132B] dark:text-white uppercase italic leading-[0.95]">
                How EduTrack <span className="text-[#0D5BFF]">Works</span>
              </h3>
              <p className="text-slate-600 dark:text-slate-300 font-semibold text-sm mt-3">
                A transparent, step-by-step workflow built for both Guardians and Verified Tutors across Bangladesh.
              </p>
              <p
                lang="bn"
                className="font-bn text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-[1.65]"
              >
                অভিভাবক ও যাচাইকৃত শিক্ষকদের জন্য সহজ, স্বচ্ছ এবং নিরাপদ টিউশন ব্যবস্থাপনা।
              </p>
            </div>

            {/* Dual Journey Toggle with Smooth Royal Sliding Pill */}
            <div className="inline-flex flex-wrap sm:flex-nowrap p-1.5 rounded-2xl royal-surface self-start lg:self-auto w-full sm:w-auto gap-1 relative">
              <button
                type="button"
                onClick={() => setHowItWorksRole('student')}
                className={`relative flex-1 sm:flex-initial min-h-[42px] px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap z-10 ${
                  howItWorksRole === 'student'
                    ? 'text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#0B132B] dark:hover:text-white'
                }`}
              >
                {howItWorksRole === 'student' && (
                  <motion.span
                    layoutId="how-it-works-role-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#0D5BFF] to-[#2563EB] shadow-[0_6px_16px_-6px_rgba(13,91,255,0.55)] -z-10"
                  />
                )}
                For Students &amp; Guardians
              </button>
              <button
                type="button"
                onClick={() => setHowItWorksRole('tutor')}
                className={`relative flex-1 sm:flex-initial min-h-[42px] px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap z-10 ${
                  howItWorksRole === 'tutor'
                    ? 'text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#0B132B] dark:hover:text-white'
                }`}
              >
                {howItWorksRole === 'tutor' && (
                  <motion.span
                    layoutId="how-it-works-role-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#0D5BFF] to-[#2563EB] shadow-[0_6px_16px_-6px_rgba(13,91,255,0.55)] -z-10"
                  />
                )}
                For Tutors &amp; Educators
              </button>
            </div>
          </div>

          <div className="grid md:grid-cols-4 gap-8 relative">
            {/* Connection Line (Hidden on Mobile) */}
            <div className="hidden md:block absolute top-[40px] left-[10%] right-[10%] h-[2px] bg-slate-200 dark:bg-slate-800/80 z-0 overflow-hidden">
              <motion.div 
                initial={{ scaleX: 0, originX: 0 }}
                whileInView={{ scaleX: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 1.5, ease: "easeInOut", delay: 0.1 }}
                className="w-full h-full bg-gradient-to-r from-slate-200 via-[#0D5BFF] to-slate-200 dark:from-slate-800 dark:via-[#0D5BFF] dark:to-slate-800"
              />
            </div>

            {howItWorksRole === 'student' ? (
              <>
                <Step 
                  number="01" 
                  title="Search or Post" 
                  desc="Filter verified tutors by subject, class, or district, or post a custom tuition circular in seconds."
                  bnDesc="বিষয়, শ্রেণি ও এলাকা অনুযায়ী শিক্ষক খুঁজুন অথবা টিউশন পোস্ট দিন।"
                  index={0}
                />
                <Step 
                  number="02" 
                  title="Review & Connect" 
                  desc="Compare university credentials, experience, and reviews, then message or schedule a demo class."
                  bnDesc="প্রোফাইল যাচাই করে সরাসরি মেসেজ বা ডেমো ক্লাসের সময় ঠিক করুন।"
                  index={1}
                />
                <Step 
                  number="03" 
                  title="Track Attendance" 
                  desc="Monitor live GPS transit during active sessions and approve digital class logs and homework."
                  bnDesc="ক্লাসের হাজিরা, লাইভ ট্রানজিট ও হোমওয়ার্ক ড্যাশবোর্ডেই দেখুন।"
                  index={2}
                />
                <Step 
                  number="04" 
                  title="Secure Billing" 
                  desc="Settle monthly or session tuition fees transparently with verified digital receipts."
                  bnDesc="মাসিক টিউশন ফি ও ডিজিটাল রসিদ স্বচ্ছভাবে সংরক্ষণ করুন।"
                  index={3}
                />
              </>
            ) : (
              <>
                <Step 
                  number="01" 
                  title="Register & Verify" 
                  desc="Create your educator profile and submit any ONE valid ID — National ID (NID) or University/College ID — for manual verification."
                  bnDesc="প্রোফাইল তৈরি করে এনআইডি বা বিশ্ববিদ্যালয়/কলেজ আইডি জমা দিন।"
                  index={0}
                />
                <Step 
                  number="02" 
                  title="Apply to Tuitions" 
                  desc="Browse live guardian tuition circulars in your preferred areas or receive direct booking requests."
                  bnDesc="নিজের দক্ষতা অনুযায়ী টিউশনের সুযোগ খুঁজুন।"
                  index={1}
                />
                <Step 
                  number="03" 
                  title="Teach & Log" 
                  desc="Conduct home or online classes, share GPS check-ins, and log daily topics and homework."
                  bnDesc="প্রতিদিনের ক্লাসের বিষয় ও হোমওয়ার্ক সহজেই লগ করুন।"
                  index={2}
                />
                <Step 
                  number="04" 
                  title="Earn & Grow" 
                  desc="Receive verified tuition payments, build 5-star guardian reviews, and grow your tutoring career."
                  bnDesc="ভালো রিভিউ অর্জন করে নিয়মিত টিউশন ক্যারিয়ার গড়ে তুলুন।"
                  index={3}
                />
              </>
            )}
          </div>
        </div>
      </section>

      {/* Verified Real-User Reviews Section */}
      <section className="relative z-10 py-16 sm:py-24 bg-transparent transition-colors duration-300 overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="text-center mb-12">
            <h2 className="text-sm font-black text-[#0D5BFF] uppercase tracking-[0.3em] mb-3">Success Stories</h2>
            <h3 className="text-3xl sm:text-4xl lg:text-5xl font-black font-heading text-[#0B132B] dark:text-white uppercase italic">
              Trusted By <span className="text-[#0D5BFF]">Guardians &amp; Tutors</span>
            </h3>
            <p className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mt-3 max-w-lg mx-auto">
              See how EduTrack brings discipline, verified safety, and transparency to home tutoring.
            </p>
            <p
              lang="bn"
              className="font-bn text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1.5 max-w-lg mx-auto"
            >
              সারা বাংলাদেশের অভিভাবক ও শিক্ষকদের আস্থার প্ল্যাটফর্ম।
            </p>
          </div>

          <RealUserSuccessStories />
        </div>
      </section>

      {/* Interactive Frequently Asked Questions (FAQ) Section */}
      <section id="faq" className="relative z-10 py-16 sm:py-24 bg-transparent border-t border-slate-200/45 dark:border-slate-800/50 transition-colors duration-300 scroll-mt-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-sm font-black text-[#0D5BFF] uppercase tracking-[0.3em] mb-3">Common Concerns</h2>
            <h3 className="text-3xl sm:text-4xl lg:text-5xl font-black font-heading text-[#0B132B] dark:text-white uppercase italic">
              Frequently Asked <span className="text-[#0D5BFF]">Questions</span>
            </h3>
            <p className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mt-3">
              Quick, honest answers regarding verification, safety, matchings, and billing structures.
            </p>
            <p
              lang="bn"
              className="font-bn text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1.5"
            >
              টিউটর যাচাই, নিরাপত্তা ও মাসিক টিউশন বেতন সংক্রান্ত সাধারণ প্রশ্নের উত্তর।
            </p>
          </div>

          <div className="space-y-4">
            <FAQAccordionList />
          </div>
        </div>
      </section>

      {/* SEO Directory & Academic Curriculums across Bangladesh */}
      <section className="relative z-10 py-14 sm:py-20 bg-transparent border-t border-slate-200/45 dark:border-slate-800/50 transition-colors duration-300" id="curriculums">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          {/* Header */}
          <div className="text-center mb-10 sm:mb-12">
            <p className="text-xs font-black text-[#0D5BFF] dark:text-blue-400 uppercase tracking-[0.25em] mb-3">
              Nationwide Educational Coverage
            </p>
            <h2 className="text-2xl sm:text-4xl lg:text-[2.75rem] font-black font-heading text-[#0B132B] dark:text-white uppercase italic tracking-tight text-balance max-w-3xl mx-auto leading-[1.1]">
              Home &amp; Online Tutors for <span className="text-[#0D5BFF]">Every Curriculum</span>
            </h2>
            <p className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 mt-3 max-w-2xl mx-auto leading-relaxed">
              From English Medium Cambridge &amp; Edexcel to National Curriculum SSC, HSC, and BUET/Medical Admission Mentors.
            </p>
            <p
              lang="bn"
              className="font-bn text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1.5 max-w-xl mx-auto leading-[1.65]"
            >
              বাংলা মিডিয়াম, ইংলিশ ভার্সন, ইংলিশ মিডিয়াম এবং ভর্তি পরীক্ষার জন্য অভিজ্ঞ গৃহশিক্ষক।
            </p>
          </div>

          {/* Curriculum Categories Grid */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 sm:gap-6">
            
            <div className="royal-surface royal-card-hover p-6 rounded-3xl flex flex-col justify-between">
              <div>
                <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100/80 dark:border-blue-800/40 text-[#0D5BFF] dark:text-blue-400 flex items-center justify-center mb-4">
                  <BookOpen className="w-5 h-5" />
                </div>
                <h3 className="text-base font-extrabold text-[#0B132B] dark:text-white tracking-tight mb-2">
                  English Medium
                </h3>
                <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed font-medium mb-4">
                  Specialized tutors for Cambridge (CIE) &amp; Edexcel curriculums: IGCSE, O Level, and A Level Pure Math, Physics, Chemistry, Economics &amp; Biology.
                </p>
              </div>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 pt-3 border-t border-blue-100/70 dark:border-slate-800">
                O Level · A Level · Edexcel / CIE
              </p>
            </div>

            <div className="royal-surface royal-card-hover p-6 rounded-3xl flex flex-col justify-between">
              <div>
                <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-100/80 dark:border-emerald-800/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-4">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <h3 className="text-base font-extrabold text-[#0B132B] dark:text-white tracking-tight mb-2">
                  SSC &amp; HSC Science
                </h3>
                <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed font-medium mb-4">
                  High-scoring mentors for National Curriculum Bangla &amp; English Version: Higher Mathematics, Physics, Chemistry, Biology, and ICT.
                </p>
              </div>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 pt-3 border-t border-blue-100/70 dark:border-slate-800">
                SSC 2025/26 · HSC Science · English Version
              </p>
            </div>

            <div className="royal-surface royal-card-hover p-6 rounded-3xl flex flex-col justify-between">
              <div>
                <div className="w-11 h-11 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-100/80 dark:border-amber-800/40 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-4">
                  <Award className="w-5 h-5" />
                </div>
                <h3 className="text-base font-extrabold text-[#0B132B] dark:text-white tracking-tight mb-2">
                  Admission Coaching
                </h3>
                <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed font-medium mb-4">
                  Learn from top university toppers from BUET, Dhaka University (DU &apos;Ka&apos; &amp; IBA), Medical Colleges, and GST University Clusters.
                </p>
              </div>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 pt-3 border-t border-blue-100/70 dark:border-slate-800">
                BUET Engg · Medical / DMC · DU &apos;Ka&apos; / IBA
              </p>
            </div>

            <div className="royal-surface royal-card-hover p-6 rounded-3xl flex flex-col justify-between">
              <div>
                <div className="w-11 h-11 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-100/80 dark:border-indigo-800/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-4">
                  <Building2 className="w-5 h-5" />
                </div>
                <h3 className="text-base font-extrabold text-[#0B132B] dark:text-white tracking-tight mb-2">
                  Languages &amp; Skills
                </h3>
                <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed font-medium mb-4">
                  Personalized 1-on-1 tutoring for Spoken English, IELTS preparation, Holy Quran &amp; Tajweed recitation, and Python / Web Programming.
                </p>
              </div>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 pt-3 border-t border-blue-100/70 dark:border-slate-800">
                Spoken English · IELTS 7.5+ · Quran / Arabic
              </p>
            </div>

          </div>

        </div>
      </section>

      {/* Lower CTA & Official Android App Download Card */}
      <section className="relative z-10 py-14 sm:py-20 bg-transparent transition-colors duration-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-gradient-to-br from-[#081028] via-[#0B1638] to-[#10214F] rounded-3xl sm:rounded-[2rem] p-6 sm:p-10 lg:p-12 relative overflow-hidden border border-blue-400/20 shadow-[0_30px_80px_-24px_rgba(7,13,31,0.72)]">
            <div className="absolute top-0 right-0 w-80 h-80 bg-[#0D5BFF]/28 rounded-full blur-3xl -mr-28 -mt-28 pointer-events-none" />
            <div className="absolute bottom-0 left-0 w-72 h-72 bg-indigo-500/18 rounded-full blur-3xl -ml-24 -mb-24 pointer-events-none" />
            <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 items-center relative z-10">
              {/* Left: Primary Conversion Action */}
              <div className="lg:col-span-7 text-center lg:text-left">
                <h2 className="text-3xl sm:text-5xl lg:text-[3.5rem] font-black font-heading text-white leading-[1.02] uppercase italic mb-4 text-balance">
                  Ready to <span className="text-blue-400">Start?</span>
                </h2>
                <p className="text-slate-200 text-sm sm:text-base mb-2.5 max-w-xl mx-auto lg:mx-0 leading-relaxed">
                  Join thousands of parents and verified educators across Bangladesh using EduTrack for transparent home and online tutoring.
                </p>
                <p
                  lang="bn"
                  className="font-bn text-sm sm:text-base font-medium text-blue-300 mb-7 max-w-xl mx-auto lg:mx-0 leading-[1.7]"
                >
                  আপনার সন্তানের জন্য উপযুক্ত শিক্ষক খুঁজুন সহজেই।
                </p>
                <div className="flex flex-col sm:flex-row justify-center lg:justify-start items-stretch sm:items-center gap-3.5">
                  <Link
                    to={currentUser ? '/dashboard' : '/signup'}
                    onMouseEnter={() => prefetchPage('Signup')}
                    onFocus={() => prefetchPage('Signup')}
                    className="min-h-[48px] px-7 py-3.5 bg-gradient-to-r from-[#0D5BFF] to-[#2563EB] hover:from-[#1B68FF] hover:to-[#1D4ED8] text-white font-bold rounded-xl text-sm flex items-center justify-center gap-2 transition-all duration-200 active:scale-[0.98] shadow-[0_12px_28px_-10px_rgba(13,91,255,0.65)] whitespace-nowrap"
                  >
                    <span>{currentUser ? 'Open Dashboard' : 'Get Started Now'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    to="/#find-tutors"
                    onClick={(e) => {
                      e.preventDefault();
                      document.getElementById('find-tutors')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="min-h-[48px] px-7 py-3.5 bg-white/10 hover:bg-white/15 border border-white/20 text-white font-bold rounded-xl text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98] whitespace-nowrap"
                  >
                    <Search className="w-4 h-4" />
                    <span>Browse Tutors</span>
                  </Link>
                </div>
              </div>

              {/* Right: Dedicated Android App Download Card */}
              <div className="lg:col-span-5">
                <div className="bg-[#0B142C]/85 backdrop-blur-xl border border-blue-400/20 rounded-2xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl">
                  <div className="flex items-center gap-3.5 mb-4">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-emerald-400 shrink-0">
                      <Smartphone className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
                        Official Mobile App
                      </p>
                      <h3 className="text-lg font-extrabold text-white leading-tight">
                        EduTrack for Android
                      </h3>
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-2">
                    Track live GPS tutor arrival, approve session logs, and receive instant tuition alerts right on your phone.
                  </p>
                  <p lang="bn" className="font-bn text-xs text-slate-400 leading-[1.65] mb-5">
                    লাইভ জিপিএস ট্র্যাকিং ও ক্লাসের তাৎক্ষণিক আপডেটের জন্য অ্যান্ড্রয়েড অ্যাপ ডাউনলোড করুন।
                  </p>

                  <a
                    href={androidAppLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => logDownloadAttempt('footer_cta')}
                    className="w-full min-h-[46px] px-5 py-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold rounded-xl text-xs sm:text-sm uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-md shadow-emerald-500/20 cursor-pointer active:scale-[0.98]"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Android APK</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer Section */}
      <footer className="relative z-10 bg-white/80 dark:bg-[#081024]/88 backdrop-blur-xl border-t border-blue-100/80 dark:border-blue-900/35 py-14 px-4 sm:px-6 lg:px-8 transition-colors duration-300">
        <div className="max-w-7xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-10 mb-12">
          <div className="sm:col-span-2">
            <div className="flex items-center gap-3 mb-4 select-none group w-fit">
              <Logo className="w-10 h-10 sm:w-11 sm:h-11" />
              <h4 className="text-2xl font-black text-[#0B132B] dark:text-white tracking-tight transition-colors duration-200 group-hover:text-[#0D5BFF] dark:group-hover:text-blue-400">
                EduTrack
              </h4>
            </div>
            <p className="text-slate-600 dark:text-slate-300 font-medium max-w-sm leading-relaxed mb-2 text-sm">
              The premier platform for secure, verified home tutoring in Bangladesh. Built with safety, trust, and academic excellence at its core.
            </p>
            <p lang="bn" className="font-bn text-xs text-slate-600 dark:text-slate-400 max-w-sm leading-[1.65] mb-6">
              নিরাপদ ও যাচাইকৃত হোম ও অনলাইন টিউশনের বিশ্বস্ত প্ল্যাটফর্ম।
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="https://www.facebook.com/people/EduTrack-Bangladesh/61593739314956/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="EduTrack Bangladesh Official Facebook Page"
                title="Follow EduTrack Bangladesh on Facebook"
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-700 text-[#1877F2] dark:text-blue-400 hover:bg-[#1877F2] hover:text-white dark:hover:bg-[#1877F2] dark:hover:text-white hover:border-[#1877F2] text-xs font-bold transition-all cursor-pointer"
              >
                <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M22.675 0H1.325C.593 0 0 .593 0 1.325v21.351C0 23.407.593 24 1.325 24H12.82v-9.294H9.692v-3.622h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12V24h6.116c.73 0 1.323-.593 1.323-1.325V1.325C24 .593 23.407 0 22.675 0z" />
                </svg>
                <span>Facebook</span>
              </a>
              <Link
                to="/#find-tutors"
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById('find-tutors')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:text-[#0D5BFF] hover:border-[#0D5BFF] text-xs font-bold transition-all cursor-pointer"
              >
                <Search className="w-4 h-4 shrink-0" />
                <span>Find Tutors</span>
              </Link>
            </div>
          </div>
          
          <div>
            <h5 className="text-[11px] font-black text-[#0B132B] dark:text-white uppercase tracking-[0.18em] mb-4">Quick Links</h5>
            <ul className="space-y-3">
              <li>
                <Link
                  to="/#find-tutors"
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById('find-tutors')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="text-slate-600 dark:text-slate-300 hover:text-[#0D5BFF] dark:hover:text-blue-400 transition-colors text-sm font-semibold"
                >
                  Find a Tutor
                </Link>
              </li>
              <li>
                <Link
                  to="/signup?role=tutor"
                  onMouseEnter={() => prefetchPage('Signup')}
                  onFocus={() => prefetchPage('Signup')}
                  className="text-slate-600 dark:text-slate-300 hover:text-[#0D5BFF] dark:hover:text-blue-400 transition-colors text-sm font-semibold"
                >
                  Join as Tutor
                </Link>
              </li>
              <li>
                <Link
                  to="/how-it-works"
                  className="text-slate-600 dark:text-slate-300 hover:text-[#0D5BFF] dark:hover:text-blue-400 transition-colors text-sm font-semibold"
                >
                  How It Works
                </Link>
              </li>
              <li>
                <Link
                  to="/about"
                  className="text-slate-600 dark:text-slate-300 hover:text-[#0D5BFF] dark:hover:text-blue-400 transition-colors text-sm font-semibold"
                >
                  About EduTrack
                </Link>
              </li>
              <li>
                <Link
                  to="/faq"
                  className="text-slate-600 dark:text-slate-300 hover:text-[#0D5BFF] dark:hover:text-blue-400 transition-colors text-sm font-semibold"
                >
                  FAQ
                </Link>
              </li>
              <li>
                <Link
                  to="/contact"
                  className="text-slate-600 dark:text-slate-300 hover:text-[#0D5BFF] dark:hover:text-blue-400 transition-colors text-sm font-semibold"
                >
                  Contact
                </Link>
              </li>
              <li>
                <Link
                  to="/login"
                  onMouseEnter={() => prefetchPage('Login')}
                  onFocus={() => prefetchPage('Login')}
                  className="text-slate-600 dark:text-slate-300 hover:text-[#0D5BFF] dark:hover:text-blue-400 transition-colors text-sm font-semibold"
                >
                  Sign In
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h5 className="text-[11px] font-black text-[#0B132B] dark:text-white uppercase tracking-[0.18em] mb-4">Contact</h5>
            <p className="text-slate-600 dark:text-slate-300 text-sm font-semibold mb-2">Chattogram, Bangladesh</p>
            <a
              href="mailto:m13hmahadi@gmail.com"
              className="text-[#0D5BFF] dark:text-blue-400 hover:underline text-sm font-semibold break-all"
            >
              m13hmahadi@gmail.com
            </a>
          </div>

          <div>
            <h5 className="text-[11px] font-black text-[#0B132B] dark:text-white uppercase tracking-[0.18em] mb-4">Android App</h5>
            <p className="text-slate-600 dark:text-slate-300 text-xs font-medium leading-relaxed mb-2">
              Download our official mobile app for real-time tracking, alerts, and class updates.
            </p>
            <p lang="bn" className="font-bn text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed mb-4">
              লাইভ লোকেশন ট্র্যাকিং ও ক্লাস আপডেটের জন্য অ্যান্ড্রয়েড অ্যাপ ডাউনলোড করুন।
            </p>
            <a 
              href={androidAppLink} 
              target="_blank" 
              rel="noopener noreferrer" 
              onClick={() => logDownloadAttempt('footer')}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 bg-emerald-500 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-bold uppercase tracking-wider rounded-xl transition-all shadow-sm shadow-emerald-500/15 cursor-pointer"
            >
              <Smartphone className="w-4 h-4" />
              <span>Download APK</span>
            </a>
          </div>
        </div>

        {/* Curated City & Subject Tutor Directories */}
        <div className="max-w-7xl mx-auto py-6 border-t border-slate-200/70 dark:border-slate-800/70">
          <p className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-[0.16em] mb-3">
            Verified Tutor Directories Across Bangladesh
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <Link to="/tutors/dhaka" className="hover:text-[#0D5BFF] dark:hover:text-blue-400 transition-colors">Tutors in Dhaka</Link>
            <Link to="/tutors/chattogram" className="hover:text-[#0D5BFF] dark:hover:text-blue-400 transition-colors">Tutors in Chattogram</Link>
            <Link to="/tutors/sylhet" className="hover:text-[#0D5BFF] dark:hover:text-blue-400 transition-colors">Tutors in Sylhet</Link>
            <Link to="/tutors/rajshahi" className="hover:text-[#0D5BFF] dark:hover:text-blue-400 transition-colors">Tutors in Rajshahi</Link>
            <Link to="/tutors/khulna" className="hover:text-[#0D5BFF] dark:hover:text-blue-400 transition-colors">Tutors in Khulna</Link>
            <Link to="/tutors/mathematics" className="hover:text-[#0D5BFF] dark:hover:text-blue-400 transition-colors">Mathematics Tutors</Link>
            <Link to="/tutors/science" className="hover:text-[#0D5BFF] dark:hover:text-blue-400 transition-colors">Science Tutors</Link>
            <Link to="/tutors/english-medium" className="hover:text-[#0D5BFF] dark:hover:text-blue-400 transition-colors">English Medium (O/A Level)</Link>
            <Link to="/tutors/ssc-hsc" className="hover:text-[#0D5BFF] dark:hover:text-blue-400 transition-colors">SSC &amp; HSC Tutors</Link>
            <Link to="/tutors/admission" className="hover:text-[#0D5BFF] dark:hover:text-blue-400 transition-colors">Admission Mentors</Link>
          </div>
        </div>
        
        <div className="max-w-7xl mx-auto pt-8 border-t border-slate-200/70 dark:border-slate-800 flex flex-col md:flex-row items-center justify-between gap-6">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
            © {new Date().getFullYear()} EduTrack Bangladesh. All rights reserved.
          </p>
          <motion.a
            href="https://mahadihossain.vercel.app"
            target="_blank"
            rel="noopener noreferrer"
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ type: "spring", stiffness: 100, delay: 0.2 }}
            whileHover={{ scale: 1.03, y: -2 }}
            className="flex items-center gap-2.5 group cursor-pointer bg-slate-50/70 dark:bg-[#1E293B]/60 px-4 py-2 rounded-2xl border border-slate-200/70 dark:border-slate-800 hover:border-[#0D5BFF]/40 hover:bg-white dark:hover:bg-[#1E293B] transition-all duration-300"
          >
            <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 uppercase italic tracking-widest">
              INDEPENDENTLY ENGINEERED BY
            </span>
            <div className="relative">
              <span className="text-[11px] font-black text-[#0B132B] dark:text-white uppercase italic tracking-wider group-hover:text-[#0D5BFF] transition-colors duration-300">
                Mohammed Mahadi Hossain
              </span>
              <span className="absolute -bottom-1 left-0 w-0 h-[2px] bg-gradient-to-r from-[#0D5BFF] to-[#1EA5FC] group-hover:w-full transition-all duration-300 rounded-full" />
            </div>
          </motion.a>
        </div>
      </footer>
      <AppErrorBoundary level="widget" sectionName="AI Assistant">
        <React.Suspense fallback={null}>
          <AIChatWidget />
        </React.Suspense>
      </AppErrorBoundary>

      {/* One-time Android App Download Popup */}
      <AnimatePresence>
        {showDownloadPopup && (
          <div className="fixed inset-0 bg-[#0B132B]/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ type: "spring", duration: 0.5 }}
              className="relative bg-white dark:bg-[#111A2E] border border-slate-100 dark:border-slate-800/80 rounded-3xl p-5 sm:p-8 max-w-md w-full max-h-[90dvh] overflow-y-auto shadow-2xl text-center"
            >
              {/* Decorative Background Glows */}
              <div className="absolute top-0 right-0 w-32 h-32 bg-[#0D5BFF]/5 rounded-full blur-2xl pointer-events-none" />
              <div className="absolute bottom-0 left-0 w-32 h-32 bg-emerald-500/5 rounded-full blur-2xl pointer-events-none" />

              {/* Close Button */}
              <button
                onClick={handleDismissPopup}
                className="absolute top-3 right-3 sm:top-4 sm:right-4 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 transition-colors p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-[#1E293B]/60 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>

              {/* Icon Container */}
              <div className="mx-auto w-16 h-16 bg-gradient-to-tr from-emerald-500 to-teal-400 rounded-2xl flex items-center justify-center text-white mb-6 shadow-xl shadow-emerald-500/20 relative group">
                <Smartphone className="w-8 h-8" />
                <div className="absolute -bottom-1 -right-1 w-6 h-6 bg-[#0D5BFF] rounded-lg flex items-center justify-center text-white border-2 border-white dark:border-[#111A2E] shadow-md">
                  <Download className="w-3.5 h-3.5" />
                </div>
              </div>

              {/* Headings */}
              <h3 className="text-xl font-black text-[#0B132B] dark:text-white uppercase tracking-wider mb-2">
                EduTrack Bangladesh
              </h3>
              <p className="text-xs font-bold text-emerald-500 dark:text-emerald-400 uppercase tracking-widest mb-4">
                Official Android App
              </p>

              {/* Description */}
              <p className="text-slate-500 dark:text-slate-400 text-sm font-medium leading-relaxed mb-6">
                Take tracking and tutor coordination with you on the go! Experience real-time GPS updates, NID verification checking, and instant class scheduling directly from your smartphone.
              </p>

              {/* Action Buttons */}
              <div className="flex flex-col gap-3">
                <a
                  href={androidAppLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => { logDownloadAttempt('popup'); handleDismissPopup(); }}
                  className="w-full py-4 bg-emerald-500 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-black rounded-2xl text-xs uppercase tracking-widest transition-all shadow-lg shadow-emerald-500/10 hover:shadow-emerald-500/25 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Smartphone className="w-4 h-4" />
                  Download APK
                </a>
                <button
                  onClick={handleDismissPopup}
                  className="w-full py-3.5 bg-slate-50 hover:bg-slate-100 dark:bg-[#1E293B]/50 dark:hover:bg-[#1E293B]/80 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-bold rounded-2xl text-xs uppercase tracking-widest transition-all cursor-pointer"
                >
                  No thanks, maybe later
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <GuestSignInModal
        isOpen={guestSignInOpen}
        onClose={() => setGuestSignInOpen(false)}
        action="favorite"
        redirectTo="/#find-tutors"
      />
    </div>
  );
}

const DEFAULT_FALLBACK_STORIES = [
  {
    id: "story_1",
    quote: "EduTrack has completely eliminated my anxiety regarding my child's home tutoring. The ability to monitor active GPS transit maps and receive verified class logs after every session is incredibly reassuring.",
    author: "Nusrat Jahan",
    role: "Parent of Grade 9 Student",
    location: "Gulshan, Dhaka",
    rating: 5,
    avatar: "",
    badge: "ambassador"
  },
  {
    id: "story_2",
    quote: "Finding high-quality home tutoring used to require tedious networking. EduTrack verified my BUET credentials in a few hours, and I connected with 3 wonderful students immediately. The automated billing is a lifesaver.",
    author: "Tanvir Rahman",
    role: "Mathematics Tutor",
    location: "BUET, CSE '24",
    rating: 5,
    avatar: "",
    badge: "verified_member"
  },
  {
    id: "story_3",
    quote: "The automated bKash payment tracking saves us from awkward monthly salary conversations. Everything is transparently logged. Our tutor from DU is exceptionally disciplined and knowledgeable.",
    author: "Dr. M. A. Karim",
    role: "Parent of Grade 12 Student",
    location: "Halishahar, Chattogram",
    rating: 5,
    avatar: "",
    badge: "verified_match"
  }
];

const RealUserSuccessStories = () => {
  const [stories, setStories] = React.useState<any[]>([]);
  const [rawCustomStories, setRawCustomStories] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [editModalOpen, setEditModalOpen] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [successMsg, setSuccessMsg] = React.useState("");

  const currentUser = useAppStore(state => state.currentUser);
  const isAdmin = currentUser?.role === 'admin' || 
                  currentUser?.email === 'edutrackbangladesh@gmail.com' || 
                  currentUser?.email === 'm13hmahadi.personal@gmail.com';

  React.useEffect(() => {
    let unsubscribe: () => void = () => {};

    const setupListener = async () => {
      try {
        const { collection, query, where, onSnapshot, getDocs, setDoc, doc, limit } = await import('firebase/firestore');
        const { db } = await import('../lib/firebase');

        const reviewsRef = collection(db, 'reviews');
        
        // Only admins may auto-seed initial fallback stories if collection is empty
        if (isAdmin) {
          const snap = await getDocs(query(reviewsRef, limit(1)));
          if (snap.empty) {
            for (const s of DEFAULT_FALLBACK_STORIES) {
              await setDoc(doc(db, 'reviews', s.id), {
                ...s,
                featured: true,
                showOnHomePage: true,
                createdAt: new Date().toISOString()
              });
            }
          }
        }

        // Bounded real-time query for featured reviews
        const q = isAdmin 
          ? query(reviewsRef, limit(50)) 
          : query(reviewsRef, where('featured', '==', true), limit(12));

        unsubscribe = onSnapshot(q, (snapshot) => {
          const list: any[] = [];
          snapshot.forEach((docSnap) => {
            const rawData = docSnap.data();
            const sanitized = sanitizeLegacyReviewRecord(rawData, docSnap.id);
            if (sanitized) {
              list.push(sanitized);
            }
          });

          // Sort or ensure we have at least 3 reviews on home screen using fallbacks if list is too small
          let finalStories = [...list];
          if (finalStories.length < 3) {
            const currentAuthors = finalStories.map(s => s.author);
            for (const fallback of DEFAULT_FALLBACK_STORIES) {
              if (finalStories.length >= 3) break;
              const safeFallback = sanitizeLegacyReviewRecord(fallback, fallback.id) || fallback;
              if (!currentAuthors.includes(safeFallback.author)) {
                finalStories.push({
                  ...safeFallback,
                  isFallback: true,
                  featured: true,
                  showOnHomePage: true
                });
              }
            }
          }

          setStories(finalStories);
          setRawCustomStories(list);
          setLoading(false);
        }, (error) => {
          console.error("Error in onSnapshot for reviews:", error);
          setLoading(false);
        });

      } catch (err) {
        console.error("Error setting up Firestore listener:", err);
        setLoading(false);
      }
    };

    setupListener();

    return () => {
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [isAdmin]);

  const toggleStoryVisibility = async (storyId: string) => {
    try {
      setIsSaving(true);
      const { doc, updateDoc } = await import('firebase/firestore');
      const { db } = await import('../lib/firebase');

      // Find the story in current local stories list
      const clickedStory = stories.find(s => s.id === storyId);
      if (!clickedStory) return;

      const currentFeatured = clickedStory.featured !== false;
      const newFeatured = !currentFeatured;

      // Update the reviews document with both properties for compatibility
      const reviewRef = doc(db, 'reviews', storyId);
      await updateDoc(reviewRef, { 
        featured: newFeatured,
        showOnHomePage: newFeatured
      });

      setIsSaving(false);
      setSuccessMsg(`"${clickedStory.author}" review successfully ${newFeatured ? "featured on homepage" : "hidden from visitors"}`);
      setTimeout(() => setSuccessMsg(""), 3500);
    } catch (err) {
      console.error("Error toggling story visibility:", err);
      setIsSaving(false);
      setSuccessMsg("Failed to update visibility.");
      setTimeout(() => setSuccessMsg(""), 4000);
    }
  };

  const handleSaveLiveStories = async (newCustomStories: any[]) => {
    try {
      setIsSaving(true);
      const { doc, setDoc, deleteDoc } = await import('firebase/firestore');
      const { db } = await import('../lib/firebase');

      // Filter out and identify which stories were deleted from the manager list
      const currentIds = newCustomStories.map(s => s.id);
      const deletedStories = rawCustomStories.filter(s => !currentIds.includes(s.id));
      for (const d of deletedStories) {
        await deleteDoc(doc(db, 'reviews', d.id));
      }

      // Save/Update all currently managed stories to the reviews collection (strictly anonymized, no student avatars)
      for (const story of newCustomStories) {
        const id = story.id || `custom_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
        const ref = doc(db, 'reviews', id);
        const cleanRecord = sanitizeLegacyReviewRecord(story, id);
        if (cleanRecord) {
          await setDoc(ref, cleanRecord, { merge: true });
        }
      }

      setIsSaving(false);
      setSuccessMsg("Success stories saved live successfully in real-time!");
      setTimeout(() => setSuccessMsg(""), 3000);
      setEditModalOpen(false);
    } catch (err) {
      console.error("Error saving live custom stories:", err);
      setIsSaving(false);
      setSuccessMsg("Failed to save changes. Please try again.");
      setTimeout(() => setSuccessMsg(""), 4000);
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
        {[1, 2, 3].map((n) => (
          <div key={n} className="bg-white dark:bg-[#1E293B]/50 p-8 rounded-[2rem] border border-slate-100 dark:border-slate-800/80 animate-pulse space-y-6">
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((s) => (
                <div key={s} className="w-4.5 h-4.5 bg-slate-200 dark:bg-slate-700 rounded-full"></div>
              ))}
            </div>
            <div className="space-y-3">
              <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-full"></div>
              <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-5/6"></div>
              <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-4/5"></div>
            </div>
            <div className="flex items-center gap-4 pt-6 border-t border-slate-50 dark:border-slate-800/40">
              <div className="w-11 h-11 bg-slate-200 dark:bg-slate-700 rounded-full"></div>
              <div className="space-y-2 flex-1">
                <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded w-1/3"></div>
                <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded w-1/2"></div>
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Admin Action Control Panel Trigger */}
      {isAdmin && (
        <div className="flex flex-col items-center gap-2 mb-8">
          <motion.button
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => setEditModalOpen(true)}
            className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-[#0D5BFF] to-[#1E67FF] hover:from-[#0047E0] hover:to-[#0D5BFF] text-white font-black text-[10px] uppercase tracking-widest rounded-full shadow-lg shadow-blue-500/10 border border-blue-400/20 cursor-pointer select-none"
          >
            <Settings className="w-3.5 h-3.5" />
            Admin Panel: Edit Success Stories
          </motion.button>
          
          {successMsg && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold text-[10px] uppercase tracking-wider px-3 py-1.5 rounded-full border border-emerald-500/20"
            >
              {successMsg}
            </motion.div>
          )}
        </div>
      )}

      {/* Testimonials Grid Display */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
        {stories.map((item, idx) => (
          <motion.div
            key={`${item.id || 'story'}-${idx}`}
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-50px" }}
            transition={{ duration: 0.5, delay: idx * 0.1 }}
            whileHover={{ y: -6, scale: 1.01 }}
            className={`bg-white dark:bg-[#1E293B]/60 p-6 sm:p-7 rounded-3xl border transition-all duration-300 relative flex flex-col justify-between ${
              item.showOnHomePage === false
                ? "opacity-60 border-dashed border-red-300 dark:border-red-900 bg-red-50/5 dark:bg-red-950/5"
                : "border-slate-200/80 dark:border-slate-800/80 shadow-xs hover:shadow-lg"
            }`}
          >
            <div>
              {/* Top row: Verification status label + optional Admin toggle */}
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-1.5 min-w-0">
                  {(item.isRealSession || item.badge === 'verified_match') && (
                    <span className="text-emerald-600 dark:text-emerald-400 text-[11px] font-bold flex items-center gap-1">
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" /> Real Match Review
                    </span>
                  )}
                  {(item.isRealTutor || item.badge === 'verified_member') && !item.isRealSession && item.badge !== 'verified_match' && (
                    <span className="text-[#0D5BFF] dark:text-blue-400 text-[11px] font-bold flex items-center gap-1">
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" /> Verified Member
                    </span>
                  )}
                  {item.badge === 'ambassador' && !item.isRealSession && !item.isRealTutor && (
                    <span className="text-purple-600 dark:text-purple-400 text-[11px] font-bold">
                      ★ Platform Ambassador
                    </span>
                  )}
                  {(item.isFallback || (!item.badge && !item.isRealSession && !item.isRealTutor)) && (
                    <span className="text-slate-500 dark:text-slate-400 text-[11px] font-bold">
                      Platform Ambassador
                    </span>
                  )}
                </div>

                {isAdmin ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleStoryVisibility(item.id);
                    }}
                    title={item.showOnHomePage === false ? "Show on Homepage" : "Hide from Homepage"}
                    className={`p-1.5 rounded-xl border flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer shrink-0 ${
                      item.showOnHomePage === false
                        ? "bg-red-500/15 border-red-500/30 text-red-500 hover:bg-red-500 hover:text-white"
                        : "bg-emerald-500/15 border-emerald-500/30 text-emerald-500 hover:bg-emerald-500 hover:text-white"
                    }`}
                  >
                    {item.showOnHomePage === false ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Hidden</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Visible</span>
                      </>
                    )}
                  </button>
                ) : (
                  <Quote className="w-6 h-6 text-blue-500/20 dark:text-blue-400/15 rotate-180 shrink-0" />
                )}
              </div>

              <div className="flex gap-1 mb-4">
                {Array.from({ length: Math.round(item.rating || 5) }).map((_, i) => (
                  <Star key={i} className="w-4 h-4 text-amber-400 fill-amber-400" />
                ))}
              </div>
              <p className="text-slate-600 dark:text-slate-300 font-medium text-sm leading-relaxed mb-6 italic relative z-10">
                &ldquo;{item.quote}&rdquo;
              </p>
            </div>
            <div className="flex items-center gap-3 mt-auto pt-4 border-t border-slate-100 dark:border-slate-800/60">
              <UserAvatar
                src={item.avatar}
                name={item.author || 'User'}
                className="w-9 h-9 rounded-full border border-slate-200/70 dark:border-slate-700 shrink-0"
                fallbackClassName="bg-blue-50 dark:bg-blue-950/60 text-[#0D5BFF] dark:text-blue-300"
                textClassName="text-xs font-extrabold"
              />
              <div className="min-w-0">
                <h4 className="text-xs font-extrabold text-[#0B132B] dark:text-white tracking-wide truncate">{item.author}</h4>
                <p className="text-[11px] font-bold text-[#0D5BFF] dark:text-blue-400 mt-0.5 truncate">{item.role}</p>
                <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {item.location} {item.tutorUni ? `· ${item.tutorUni}` : ''}
                </p>
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      {/* Admin Testimonial Manager Modal */}
      <AnimatePresence>
        {editModalOpen && (
          <AdminTestimonialManager
            isOpen={editModalOpen}
            onClose={() => setEditModalOpen(false)}
            initialStories={rawCustomStories}
            onSave={handleSaveLiveStories}
            isSaving={isSaving}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

// Sub-component: Administrative Testimonials Editor & Form Manager
const AdminTestimonialManager = ({
  isOpen,
  onClose,
  initialStories,
  onSave,
  isSaving
}: {
  isOpen: boolean;
  onClose: () => void;
  initialStories: any[];
  onSave: (stories: any[]) => Promise<void>;
  isSaving: boolean;
}) => {
  const [managerStories, setManagerStories] = React.useState<any[]>(() => {
    // Make sure we have a deep/clean copy of initial stories
    return JSON.parse(JSON.stringify(initialStories)).map((s: any) => {
      if (!s.id) s.id = `story_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      return s;
    });
  });

  const [selectedStoryId, setSelectedStoryId] = React.useState<string | null>(
    managerStories.length > 0 ? managerStories[0].id : null
  );

  const selectedStory = managerStories.find(s => s.id === selectedStoryId) || null;

  // Deletion confirmation state
  const [deleteConfirmId, setDeleteConfirmId] = React.useState<string | null>(null);

  // Form states
  const [formAuthor, setFormAuthor] = React.useState("");
  const [formRole, setFormRole] = React.useState("");
  const [formLocation, setFormLocation] = React.useState("");
  const [formRating, setFormRating] = React.useState(5);
  const [formQuote, setFormQuote] = React.useState("");
  const [formAvatar, setFormAvatar] = React.useState("");
  const [formBadge, setFormBadge] = React.useState("none");
  const [formShowOnHomePage, setFormShowOnHomePage] = React.useState(true);

  // Tabbed layout inside admin selector side panel
  const [activeTab, setActiveTab] = React.useState<"list" | "import">("list");
  const [sessionCandidates, setSessionCandidates] = React.useState<any[]>([]);
  const [candidatesLoading, setCandidatesLoading] = React.useState(false);

  // Fetch rated sessions to populate the import tab
  React.useEffect(() => {
    if (isOpen) {
      const fetchCandidates = async () => {
        try {
          setCandidatesLoading(true);
          const { collection, query, where, getDocs, doc, getDoc, limit } = await import('firebase/firestore');
          const { db } = await import('../lib/firebase');

          const sessionsRef = collection(db, 'sessions');
          const qSessions = query(sessionsRef, where('rating', '>', 0), limit(40));
          const sessionsSnap = await getDocs(qSessions);
          
          const candidates: any[] = [];
          for (const sDoc of sessionsSnap.docs) {
            const sData = sDoc.data();
            
            // Get anonymized student label (never store full name or private photo URL in public testimonials)
            let studentName = 'Verified Student';
            let studentDistrict = '';
            if (sData.studentId) {
              try {
                const studentSnap = await getDoc(doc(db, 'users', sData.studentId));
                if (studentSnap.exists()) {
                  const sUser = studentSnap.data();
                  studentName = anonymizeReviewerName(sUser.name || 'Verified Student');
                  studentDistrict = redactPublicFreeText(sUser.district || sUser.area || '', 80);
                }
              } catch (studentErr) {
                console.warn("Error fetching student info:", studentErr);
              }
            }

            candidates.push({
              id: sDoc.id,
              quote: redactPublicFreeText(
                sData.feedback || `Highly structured session. The tutoring was exceptionally clear and professional for ${sData.subject || 'academics'}.`,
                600
              ),
              author: studentName,
              role: sData.subject ? `Student / Parent (${redactPublicFreeText(sData.subject, 80)})` : 'Student Guardian',
              location: studentDistrict || 'Dhaka',
              rating: sData.rating || 5,
              avatar: "",
              badge: 'verified_match',
              isRealSession: true,
              featured: true,
              showOnHomePage: true
            });
          }

          setSessionCandidates(candidates);
          setCandidatesLoading(false);
        } catch (err) {
          console.error("Error fetching session candidates:", err);
          setCandidatesLoading(false);
        }
      };

      fetchCandidates();
    }
  }, [isOpen]);

  const handleImportCandidate = (cand: any) => {
    // Check if already in list
    if (managerStories.some(s => s.id === cand.id)) {
      return;
    }

    const newStory = {
      ...cand,
      id: cand.id || `custom_${Date.now()}`
    };

    setManagerStories(prev => [...prev, newStory]);
    setSelectedStoryId(newStory.id);
    setActiveTab("list");
  };

  // Load selected story into form states
  React.useEffect(() => {
    if (selectedStory) {
      setFormAuthor(selectedStory.author || "");
      setFormRole(selectedStory.role || "");
      setFormLocation(selectedStory.location || "");
      setFormRating(selectedStory.rating || 5);
      setFormQuote(selectedStory.quote || "");
      setFormAvatar(selectedStory.avatar || "");
      setFormBadge(selectedStory.badge || "none");
      setFormShowOnHomePage(selectedStory.showOnHomePage !== false);
    } else {
      setFormAuthor("");
      setFormRole("");
      setFormLocation("");
      setFormRating(5);
      setFormQuote("");
      setFormAvatar("");
      setFormBadge("none");
      setFormShowOnHomePage(true);
    }
  }, [selectedStoryId]);

  const avatarPresets = [
    { name: "Initials Monogram", url: "" }
  ];

  const handleUpdateStoryInList = () => {
    if (!selectedStoryId) return;
    setManagerStories(prev => prev.map(s => {
      if (s.id === selectedStoryId) {
        return {
          ...s,
          author: formAuthor,
          role: formRole,
          location: formLocation,
          rating: Number(formRating),
          quote: formQuote,
          avatar: formAvatar,
          badge: formBadge,
          showOnHomePage: formShowOnHomePage
        };
      }
      return s;
    }));
  };

  const handleCreateNewStory = () => {
    const newId = `custom_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    const newStory = {
      id: newId,
      author: "New Storyteller",
      role: "Student Guardian",
      location: "Dhaka",
      rating: 5,
      quote: "Type a beautiful success story quote here about classroom achievements, NID verifications, and professional tutors.",
      avatar: avatarPresets[0].url,
      badge: "none",
      showOnHomePage: true
    };

    setManagerStories(prev => [...prev, newStory]);
    setSelectedStoryId(newId);
  };

  const handleDeleteStoryConfirm = (idToDelete: string) => {
    const remaining = managerStories.filter(s => s.id !== idToDelete);
    setManagerStories(remaining);
    if (selectedStoryId === idToDelete) {
      setSelectedStoryId(remaining.length > 0 ? remaining[0].id : null);
    }
    setDeleteConfirmId(null);
  };

  const handleMoveUp = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (idx === 0) return;
    setManagerStories(prev => {
      const copy = [...prev];
      const temp = copy[idx];
      copy[idx] = copy[idx - 1];
      copy[idx - 1] = temp;
      return copy;
    });
  };

  const handleMoveDown = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (idx === managerStories.length - 1) return;
    setManagerStories(prev => {
      const copy = [...prev];
      const temp = copy[idx];
      copy[idx] = copy[idx + 1];
      copy[idx + 1] = temp;
      return copy;
    });
  };

  return (
    <ModalPortal
      isOpen={true}
      onClose={onClose}
      level="elevated"
      ariaLabel="Manage Success Stories"
    >
      <motion.div
        initial={{ scale: 0.96, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.96, opacity: 0 }}
        transition={{ duration: 0.22 }}
        className="max-w-5xl w-full bg-white dark:bg-[#1E293B] rounded-3xl sm:rounded-[2.5rem] border border-slate-100 dark:border-slate-800 shadow-2xl max-h-[88dvh] flex flex-col overflow-hidden"
      >
        {/* Header bar */}
        <div className="px-4 sm:px-8 py-4 sm:py-6 border-b border-slate-100 dark:border-slate-800/60 flex items-center justify-between gap-3 bg-slate-50 dark:bg-[#111A2E]/50">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1.5 bg-blue-500/10 rounded-lg text-[#0D5BFF]">
                <Settings className="w-5 h-5" />
              </span>
              <h2 className="text-sm font-black text-[#0B132B] dark:text-white uppercase tracking-wider">
                Manage Success Stories (Live Editor)
              </h2>
            </div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-1">
              Add, update, or reorder client testimonies and tutor feedback featured on the home screen.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center p-2 text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-all cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Dynamic Bento Style Two Column layout */}
        <div className="flex-1 overflow-y-auto md:overflow-hidden grid grid-cols-1 md:grid-cols-5">
          {/* Left Column: Story List Selector & Import Tab */}
          <div className="md:col-span-2 border-b md:border-b-0 md:border-r border-slate-100 dark:border-slate-800/60 p-4 sm:p-6 md:overflow-y-auto flex flex-col justify-between bg-slate-50/40 dark:bg-[#111A2E]/20">
            <div className="space-y-4">
              {/* Segmented Control Tab Bar */}
              <div className="grid grid-cols-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl mb-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("list")}
                  className={`py-1.5 text-[9px] font-black uppercase tracking-wider rounded-lg transition-all cursor-pointer ${
                    activeTab === "list"
                      ? "bg-white dark:bg-slate-700 text-[#0D5BFF] dark:text-white shadow-sm"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white"
                  }`}
                >
                  Featured List ({managerStories.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("import")}
                  className={`py-1.5 text-[9px] font-black uppercase tracking-wider rounded-lg transition-all cursor-pointer ${
                    activeTab === "import"
                      ? "bg-white dark:bg-slate-700 text-[#0D5BFF] dark:text-white shadow-sm"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white"
                  }`}
                >
                  Import User Reviews ({sessionCandidates.length})
                </button>
              </div>

              {activeTab === "list" && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                      Featured Stories ({managerStories.length})
                    </span>
                    <button
                      type="button"
                      onClick={handleCreateNewStory}
                      className="flex items-center gap-1 bg-blue-500/10 text-[#0D5BFF] dark:text-blue-400 text-[9px] font-black uppercase tracking-wider px-2.5 py-1 rounded-lg border border-blue-500/15 hover:bg-[#0D5BFF] hover:text-white transition-all cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Add New
                    </button>
                  </div>

                  {managerStories.length === 0 ? (
                    <div className="text-center py-12 text-slate-400">
                      <Quote className="w-8 h-8 mx-auto opacity-20 mb-2 rotate-180" />
                      <p className="text-[10px] font-black uppercase tracking-wide">No stories defined.</p>
                      <p className="text-[9px] font-bold mt-1">Click "+ Add New" to start building one!</p>
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-[45vh] overflow-y-auto pr-1">
                      {managerStories.map((story, idx) => {
                        const isSelected = story.id === selectedStoryId;
                        return (
                          <div
                            key={`${story.id || 'story'}-${idx}`}
                            onClick={() => {
                              setSelectedStoryId(story.id);
                              setDeleteConfirmId(null);
                            }}
                            className={`p-4 rounded-2xl border text-left cursor-pointer transition-all flex items-center justify-between gap-3 ${
                              isSelected
                                ? "bg-[#0D5BFF]/5 dark:bg-[#0D5BFF]/10 border-[#0D5BFF]/40 shadow-sm"
                                : "bg-white dark:bg-[#1E293B]/40 hover:bg-slate-100/50 dark:hover:bg-slate-800/30 border-slate-100 dark:border-slate-800/50"
                            } ${story.showOnHomePage === false ? "opacity-75 border-dashed" : ""}`}
                          >
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <UserAvatar
                                src={story.avatar}
                                name={story.author || 'Story Author'}
                                className="w-9 h-9 rounded-full border border-slate-100 dark:border-slate-800 shadow-sm"
                                fallbackClassName="bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                                textClassName="text-[11px] font-black"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <h4 className="text-xs font-bold text-[#0B132B] dark:text-white break-words leading-snug">
                                    {story.author || "Unnamed Author"}
                                  </h4>
                                  {story.showOnHomePage === false ? (
                                    <span title="Hidden from landing page">
                                      <EyeOff className="w-3 h-3 text-red-400 shrink-0" />
                                    </span>
                                  ) : (
                                    <span title="Active on landing page">
                                      <Eye className="w-3 h-3 text-emerald-400 shrink-0" />
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] font-bold text-[#0D5BFF] break-words mt-0.5">
                                  {story.role || "Guardian"}
                                </p>
                              </div>
                            </div>

                            {/* Reordering / Edit controls */}
                            {deleteConfirmId === story.id ? (
                              <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteStoryConfirm(story.id)}
                                  className="px-2 py-1 text-[8px] font-black uppercase tracking-wider bg-red-500 hover:bg-red-600 text-white rounded transition-all cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmId(null)}
                                  className="px-2 py-1 text-[8px] font-black uppercase tracking-wider bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-300 rounded transition-all cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={(e) => handleMoveUp(idx, e)}
                                  className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white disabled:opacity-30 disabled:pointer-events-none rounded transition-all cursor-pointer"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === managerStories.length - 1}
                                  onClick={(e) => handleMoveDown(idx, e)}
                                  className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white disabled:opacity-30 disabled:pointer-events-none rounded transition-all cursor-pointer"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmId(story.id)}
                                  className="p-1 text-red-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 rounded transition-all cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {activeTab === "import" && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                      Real Student Reviews in Database
                    </span>
                  </div>

                  {candidatesLoading ? (
                    <div className="text-center py-12 text-slate-400 flex flex-col items-center justify-center">
                      <Loader2 className="w-6 h-6 animate-spin text-[#0D5BFF] mb-2" />
                      <p className="text-[10px] font-black uppercase tracking-wide">Loading Rated Sessions...</p>
                    </div>
                  ) : sessionCandidates.length === 0 ? (
                    <div className="text-center py-12 text-slate-400">
                      <Quote className="w-8 h-8 mx-auto opacity-20 mb-2 rotate-180" />
                      <p className="text-[10px] font-black uppercase tracking-wide">No reviews found in sessions.</p>
                      <p className="text-[9px] font-bold mt-1">Once students rate their sessions, they will appear here!</p>
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[45vh] overflow-y-auto pr-1">
                      {sessionCandidates.map((cand, idx) => {
                        const isAlreadyImported = managerStories.some(s => s.id === cand.id);
                        return (
                          <div
                            key={`${cand.id || 'cand'}-${idx}`}
                            className="p-3.5 rounded-2xl border border-slate-100 dark:border-slate-800/60 bg-white dark:bg-[#1E293B]/40 hover:bg-slate-50/50 dark:hover:bg-slate-800/20 text-left transition-all flex flex-col gap-2.5"
                          >
                            <div className="flex items-center justify-between gap-2 overflow-hidden">
                              <div className="flex items-center gap-2 min-w-0">
                                <UserAvatar
                                  src={cand.avatar}
                                  name={cand.author || 'Student'}
                                  className="w-7 h-7 rounded-full shadow-sm"
                                  fallbackClassName="bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                                  textClassName="text-[10px] font-black"
                                />
                                <div className="min-w-0">
                                  <h4 className="text-xs font-bold text-[#0B132B] dark:text-white break-words leading-snug">
                                    {cand.author}
                                  </h4>
                                  <p className="text-[11px] font-bold text-[#0D5BFF] break-words mt-0.5">
                                    {cand.role}
                                  </p>
                                </div>
                              </div>
                              <div className="flex gap-0.5 shrink-0">
                                {Array.from({ length: cand.rating }).map((_, i) => (
                                  <Star key={i} className="w-2.5 h-2.5 text-amber-400 fill-amber-400" />
                                ))}
                              </div>
                            </div>
                            <p className="text-[9.5px] font-medium text-slate-500 dark:text-slate-400 italic line-clamp-2 leading-relaxed">
                              "{cand.quote}"
                            </p>
                            <button
                              type="button"
                              disabled={isAlreadyImported}
                              onClick={() => handleImportCandidate(cand)}
                              className={`w-full py-1.5 rounded-xl text-[8.5px] font-black uppercase tracking-wider text-center transition-all cursor-pointer ${
                                isAlreadyImported
                                  ? "bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed"
                                  : "bg-[#0D5BFF] hover:bg-blue-700 text-white shadow-sm"
                              }`}
                            >
                              {isAlreadyImported ? "Already Featured" : "Import & Feature on Homepage"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800/60 flex flex-col gap-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => onSave(managerStories)}
                className="w-full flex items-center justify-center gap-2 bg-[#0D5BFF] hover:bg-[#0047E0] disabled:bg-[#0D5BFF]/50 text-white font-black text-[10px] uppercase tracking-widest py-3 rounded-xl shadow-lg shadow-blue-500/10 cursor-pointer select-none"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Saving Live...
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    Save All Changes Live
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Right Column: Add/Edit Details Form */}
          <div className="md:col-span-3 p-4 sm:p-8 md:overflow-y-auto bg-white dark:bg-[#1E293B]">
            {selectedStory ? (
              <div className="space-y-6">
                <div>
                  <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 mb-1">
                    Edit Testimony Parameters
                  </h3>
                  <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wide">
                    Live changes made to this form are temporarily stored in list memory. Click "Save All Changes Live" on the left panel to persist them.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Author Name */}
                  <div className="space-y-1.5">
                    <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 block">
                      Author Full Name
                    </label>
                    <input
                      type="text"
                      value={formAuthor}
                      onChange={(e) => {
                        setFormAuthor(e.target.value);
                        setManagerStories(prev => prev.map(s => s.id === selectedStoryId ? { ...s, author: e.target.value } : s));
                      }}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-[#111A2E]/40 text-xs font-bold focus:border-[#0D5BFF] focus:outline-none dark:text-white"
                      placeholder="e.g. Farhan Ahmed"
                    />
                  </div>

                  {/* Role / Subtitle */}
                  <div className="space-y-1.5">
                    <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 block">
                      Role / Subtitle / Title
                    </label>
                    <input
                      type="text"
                      value={formRole}
                      onChange={(e) => {
                        setFormRole(e.target.value);
                        setManagerStories(prev => prev.map(s => s.id === selectedStoryId ? { ...s, role: e.target.value } : s));
                      }}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-[#111A2E]/40 text-xs font-bold focus:border-[#0D5BFF] focus:outline-none dark:text-white"
                      placeholder="e.g. Parent of Grade 10 Student"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Location */}
                  <div className="space-y-1.5">
                    <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 block">
                      Location / Affiliation
                    </label>
                    <input
                      type="text"
                      value={formLocation}
                      onChange={(e) => {
                        setFormLocation(e.target.value);
                        setManagerStories(prev => prev.map(s => s.id === selectedStoryId ? { ...s, location: e.target.value } : s));
                      }}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-[#111A2E]/40 text-xs font-bold focus:border-[#0D5BFF] focus:outline-none dark:text-white"
                      placeholder="e.g. Gulshan, Dhaka"
                    />
                  </div>

                  {/* Badge Choice */}
                  <div className="space-y-1.5">
                    <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 block">
                      Verification Badge
                    </label>
                    <select
                      value={formBadge}
                      onChange={(e) => {
                        setFormBadge(e.target.value);
                        setManagerStories(prev => prev.map(s => s.id === selectedStoryId ? { ...s, badge: e.target.value } : s));
                      }}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-[#111A2E]/40 text-xs font-bold focus:border-[#0D5BFF] focus:outline-none dark:text-white cursor-pointer"
                    >
                      <option value="none">Platform Ambassador (Default)</option>
                      <option value="verified_match">Real Match Review (Green Badge)</option>
                      <option value="verified_member">Verified Member (Blue Badge)</option>
                      <option value="ambassador">Platform Ambassador (Purple Badge)</option>
                    </select>
                  </div>
                </div>

                {/* Rating selection */}
                <div className="space-y-2">
                  <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 block">
                    Rating Count (1 to 5 Stars)
                  </label>
                  <div className="flex gap-2">
                    {[1, 2, 3, 4, 5].map((stars) => (
                      <button
                        key={stars}
                        type="button"
                        onClick={() => {
                          setFormRating(stars);
                          setManagerStories(prev => prev.map(s => s.id === selectedStoryId ? { ...s, rating: stars } : s));
                        }}
                        className={`px-4 py-2.5 rounded-xl border text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                          formRating === stars
                            ? "bg-amber-500/10 border-amber-500 text-amber-500"
                            : "border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 bg-slate-50/20 dark:bg-[#111A2E]/20 text-slate-400"
                        }`}
                      >
                        <Star className="w-3.5 h-3.5 fill-current" />
                        {stars}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Landing Page Visibility Toggle */}
                <div className="p-4 bg-slate-50/50 dark:bg-[#111A2E]/50 rounded-2xl border border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
                  <div className="space-y-0.5">
                    <label className="text-[10px] font-black uppercase tracking-wider text-[#0B132B] dark:text-white block">
                      Featured on Homepage landing
                    </label>
                    <p className="text-[9px] text-slate-400 font-bold uppercase tracking-wide">
                      Toggle whether this success story is visible to visitors on the landing page.
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={formShowOnHomePage}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setFormShowOnHomePage(checked);
                        setManagerStories(prev => prev.map(s => s.id === selectedStoryId ? { ...s, showOnHomePage: checked } : s));
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none dark:bg-slate-700 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-[#0D5BFF]"></div>
                  </label>
                </div>



                {/* Quote / Testimony Message */}
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 block">
                      Testimony / Quote Paragraph
                    </label>
                    <span className="text-[8.5px] font-mono font-bold text-slate-400">
                      {formQuote.length} chars
                    </span>
                  </div>
                  <textarea
                    rows={4}
                    value={formQuote}
                    onChange={(e) => {
                      setFormQuote(e.target.value);
                      setManagerStories(prev => prev.map(s => s.id === selectedStoryId ? { ...s, quote: e.target.value } : s));
                    }}
                    className="w-full px-4 py-3 rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-[#111A2E]/40 text-xs font-bold focus:border-[#0D5BFF] focus:outline-none dark:text-white leading-relaxed resize-none"
                    placeholder="Type the customer success story text..."
                  />
                </div>
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-400">
                <Settings className="w-10 h-10 text-slate-200 dark:text-slate-800 mb-4 animate-spin-slow" />
                <p className="text-xs font-black uppercase tracking-wider">No story selected</p>
                <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold max-w-xs mt-1 uppercase tracking-wide">
                  Select an existing testimonial card from the left panel to edit its details, or click "+ Add New" to write a fresh story.
                </p>
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </ModalPortal>
  );
};

const FAQAccordionList = () => {
  const [openIndex, setOpenIndex] = React.useState<number | null>(null);

  const faqs = [
    {
      q: "Is EduTrack free to join for guardians and parents?",
      a: "Absolutely. Guardians can search, filter, and message verified tutors completely free of charge. There are no hidden matching fees or registration costs."
    },
    {
      q: "How does the manual NID & Academic verification work?",
      a: "Every tutor must upload any ONE valid identity document — either their official National ID (NID) card or their University/College Student ID card. Our verification department manually confirms their academic standing and identity within 24 hours."
    },
    {
      q: "Can we request a trial class before long-term commitment?",
      a: "Yes, we highly encourage a 1-day trial class. This lets parents evaluate the teacher's tutoring style and communication skills before formalizing a full monthly schedule."
    },
    {
      q: "Is the live GPS transit tracking secure for tutors?",
      a: "Security is reciprocal. Live location tracking only activates when a tutor marks their transit status 'on the way' to an active class log, and is shared exclusively with the matched parent's dashboard, automatically self-terminating upon session clock-in."
    },
    {
      q: "How does bKash billing and class tracking work?",
      a: "Tutors submit digital class logs with specific topics, duration, and coordinates after each session. Once the parent approves, they can seamlessly pay the calculated class salary via our integrated bKash Gateway, ensuring a zero-hassle experience."
    }
  ];

  return (
    <div className="space-y-3.5">
      {faqs.map((faq, idx) => {
        const isOpen = openIndex === idx;
        return (
          <div 
            key={idx} 
            className="border border-slate-200/80 dark:border-slate-800/80 rounded-2xl overflow-hidden bg-slate-50/70 dark:bg-[#1E293B]/30 hover:bg-white dark:hover:bg-[#1E293B]/50 transition-all duration-200"
          >
            <button
              type="button"
              onClick={() => setOpenIndex(isOpen ? null : idx)}
              aria-expanded={isOpen}
              className="w-full min-h-[56px] px-5 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-4 text-left select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5BFF] cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <HelpCircle className="w-5 h-5 text-[#0D5BFF] shrink-0" />
                <span className="text-sm sm:text-base font-bold text-[#0B132B] dark:text-white leading-snug">
                  {faq.q}
                </span>
              </div>
              <div className="p-1.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-600 dark:text-slate-300 shrink-0">
                {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </div>
            </button>
            
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.22, ease: "easeInOut" }}
                >
                  <div className="px-5 sm:px-6 pb-5 pt-3 text-slate-600 dark:text-slate-300 text-sm font-medium leading-relaxed border-t border-slate-200/60 dark:border-slate-800/60">
                    {faq.a}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
};

const TrustCard = React.memo(({ icon, title, description, bnDesc }: { icon: React.ReactNode, title: string, description: string, bnDesc?: string }) => {
  return (
    <div className="group p-6 sm:p-7 rounded-3xl royal-surface royal-card-hover">
      <div className="mb-5 p-3.5 bg-blue-50/90 dark:bg-blue-950/60 shadow-2xs border border-blue-100/90 dark:border-blue-800/40 inline-block rounded-2xl text-[#0D5BFF] dark:text-blue-400 transform group-hover:scale-105 transition-transform duration-200">
        {icon}
      </div>
      <h4 className="text-xl font-black font-heading text-[#0B132B] dark:text-white mb-3 uppercase tracking-tight italic">{title}</h4>
      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-medium">
        {description}
      </p>
      {bnDesc && (
        <p lang="bn" className="font-bn text-xs text-slate-600 dark:text-slate-400 mt-3 pt-3 border-t border-blue-100/70 dark:border-slate-800/80 leading-[1.65]">
          {bnDesc}
        </p>
      )}
    </div>
  );
});

const StatBlock = React.memo(({ value, label }: { value: string, label: string }) => {
  return (
    <div className="p-8 border-r border-white/10 last:border-0 flex flex-col justify-center items-center text-center">
       <div className="text-4xl lg:text-5xl font-black font-heading text-blue-500 mb-2">{value}</div>
       <div className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-300">{label}</div>
    </div>
  );
});

const Step = React.memo(({ number, title, desc, bnDesc, index }: { number: string, title: string, desc: string, bnDesc?: string, index: number }) => {
  return (
    <motion.div 
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ 
        type: "spring", 
        stiffness: 80, 
        damping: 16,
        delay: index * 0.1 
      }}
      className="relative z-10 flex flex-col items-center md:items-start text-center md:text-left group cursor-default"
    >
      <div className="relative w-16 h-16 sm:w-20 sm:h-20 mb-5 flex items-center justify-center">
        {/* Animated glowing backplate */}
        <div className="absolute inset-0 bg-[#0D5BFF]/10 dark:bg-[#0D5BFF]/20 rounded-2xl scale-75 opacity-0 group-hover:scale-110 group-hover:opacity-100 blur-xl transition-all duration-300 z-0" />
        
        {/* Step Indicator container */}
        <div className="relative z-10 w-16 h-16 sm:w-20 sm:h-20 bg-white dark:bg-[#1E293B] rounded-2xl flex items-center justify-center border border-slate-200 dark:border-slate-700 shadow-xs group-hover:border-[#0D5BFF] group-hover:shadow-lg group-hover:shadow-[#0D5BFF]/10 group-hover:-translate-y-1 transition-all duration-300">
          <span className="text-xl sm:text-2xl font-black font-heading text-[#0B132B] dark:text-white italic group-hover:text-[#0D5BFF] transition-colors">{number}</span>
        </div>
      </div>
      
      <h4 className="text-lg sm:text-xl font-black text-[#0B132B] dark:text-white mb-2 uppercase italic group-hover:text-[#0D5BFF] transition-colors duration-300">{title}</h4>
      <p className="text-sm font-medium text-slate-600 dark:text-slate-300 leading-relaxed">
        {desc}
      </p>
      {bnDesc && (
        <p lang="bn" className="font-bn text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-[1.65]">
          {bnDesc}
        </p>
      )}
    </motion.div>
  );
});

const TutorPreviewCard = React.memo(({ 
  tutor, 
  isFavorite, 
  onToggleFavorite 
}: { 
  tutor: any; 
  isFavorite: boolean; 
  onToggleFavorite: () => void; 
}) => {
  const name = tutor.name || 'Verified Tutor';
  const institutionLabel = formatInstitutionWithLocation(
    tutor.university || tutor.uni,
    tutor.district
  );
  const subjectSummary = formatTutorSubjectsSummary(tutor, 5);
  const isVerified = isTutorVerified(tutor);
  const classRange = formatTutorClassesRange(tutor);
  const modeLabel = formatTeachingModeLabel(tutor.teachingMode || tutor.mode);

  const numericRating = Number(tutor.rating);
  const hasRating = Number.isFinite(numericRating) && numericRating > 0;
  const monthlyRate = Number(tutor.monthlyRate || tutor.expectedSalary);
  const hasMonthlyRate = Number.isFinite(monthlyRate) && monthlyRate >= 500;

  return (
    <Link 
      to={`/teachers/${tutor.id}`} 
      onMouseEnter={() => prefetchPage('TeacherProfile')}
      onFocus={() => prefetchPage('TeacherProfile')}
      className="royal-surface royal-card-hover rounded-2xl p-4 group flex flex-col justify-between gap-3 h-full min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5BFF]/60"
    >
      <div className="space-y-2.5 min-w-0">
        {/* Header: Privacy-Safe Avatar, Full Readable Name, Verification & Shortlist */}
        <div className="flex items-start gap-3 min-w-0">
          <UserAvatar
            src={undefined}
            locked={true}
            name={name}
            className="w-12 h-12 rounded-xl border border-slate-200/80 dark:border-slate-700/80 shrink-0 shadow-2xs"
            textClassName="text-sm font-black text-white"
          />

          <div className="flex-1 min-w-0">
            <h3 className="text-[15px] font-bold text-[#0B132B] dark:text-white group-hover:text-[#0D5BFF] dark:group-hover:text-blue-400 transition-colors leading-snug break-words">
              {name}
            </h3>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[11px]">
              {isVerified && (
                <span className="inline-flex items-center gap-1 font-semibold text-[#0D5BFF] dark:text-blue-400">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Verified</span>
                </span>
              )}
              {hasRating && (
                <span className="inline-flex items-center gap-0.5 font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                  <Star className="w-3 h-3 fill-amber-400 text-amber-400 shrink-0" />
                  <span>{numericRating.toFixed(1)}</span>
                </span>
              )}
              {hasMonthlyRate && (
                <span className="font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                  ৳{monthlyRate.toLocaleString('en-US')}/mo
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleFavorite();
            }}
            aria-label={isFavorite ? "Remove from Saved" : "Save Tutor"}
            title={isFavorite ? "Remove from Saved" : "Save Tutor"}
            className="min-w-[40px] min-h-[40px] -mt-1 -mr-1.5 flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/35 transition-colors cursor-pointer shrink-0"
          >
            <Heart className={`w-4 h-4 ${isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} />
          </button>
        </div>

        {/* Subjects: First 5 unique subjects + accurate "+N more" */}
        <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed break-words">
          <span className="font-medium">{subjectSummary.text}</span>
          {subjectSummary.moreLabel && (
            <span className="font-semibold text-[#0D5BFF] dark:text-blue-400 whitespace-nowrap">
              {' '}
              {subjectSummary.moreLabel}
            </span>
          )}
        </p>

        {/* Institution: Shortened intelligently with non-repeating location */}
        {institutionLabel && (
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300 leading-snug line-clamp-2 break-words">
            {institutionLabel}
          </p>
        )}
      </div>

      {/* Footer: Smart Teaching Class Range & Teaching Mode */}
      <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-200/70 dark:border-slate-800/80 text-[11px] min-w-0">
        <span className="font-semibold text-[#0B132B] dark:text-slate-100 leading-snug break-words min-w-0">
          {classRange}
        </span>
        <span className="font-semibold text-slate-600 dark:text-slate-300 shrink-0 whitespace-nowrap">
          {modeLabel}
        </span>
      </div>
    </Link>
  );
});
