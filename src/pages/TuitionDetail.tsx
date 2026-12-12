import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useAppStore } from '../store';
import { useShallow } from 'zustand/react/shallow';
import SEOHead from '../components/SEOHead';
import ApplicationStatusTracker from '../components/ApplicationStatusTracker';
import ProfileCompletionGate from '../components/ProfileCompletionGate';
import GuestSignInModal from '../components/GuestSignInModal';
import ModalPortal from '../components/ModalPortal';
import {
  calculateProfileCompletion,
  evaluateRoleMarketplaceAccess,
} from '../../shared/profileCompletion';
import { resolveApplicationTrackerState, formatDhakaDateTime } from '../../shared/tuitionLifecycle';
import { sendWorkflowEmailNotification } from '../services/mailService';
import { useBackHandler } from '../utils/mobileWebView';
import {
  ArrowLeft,
  MapPin,
  Calendar,
  Clock,
  ShieldCheck,
  BookOpen,
  DollarSign,
  Share2,
  Bookmark,
  CheckCircle,
  Briefcase,
  GraduationCap,
  UserCheck,
  PhoneCall,
  Check,
} from 'lucide-react';
import { motion } from 'motion/react';
import { collection, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { pickPublicTuitionFields } from '../../shared/tutorPrivacy';

interface TuitionData {
  id: string;
  studentId?: string;
  title: string;
  subject: string;
  studentClass: string;
  district: string;
  area?: string;
  salary?: number;
  daysPerWeek?: number;
  genderPreference?: string;
  requirements?: string;
  status?: string;
  createdAt?: string;
  applications?: Array<{
    tutorId: string;
    tutorName: string;
    tutorInstitution?: string;
    tutorSubjects?: string[];
    tutorIsVerified?: boolean;
    proposedRate?: number;
    message: string;
    status: string;
    trialDate?: string;
    trialStatus?: string;
    createdAt: string;
  }>;
}

// Fallback seed directory data matching sitemap entries
const SEED_DIRECTORY: Record<string, TuitionData> = {
  'tuition-hsc-science-dhanmondi': {
    id: 'tuition-hsc-science-dhanmondi',
    title: 'HSC Science Higher Mathematics & Physics Home Tutor',
    subject: 'Higher Mathematics, Physics',
    studentClass: 'HSC 2nd Year (Science)',
    district: 'Dhaka',
    area: 'Dhanmondi (Near Road 27)',
    salary: 8000,
    daysPerWeek: 3,
    genderPreference: 'Any (BUET / DU Preferred)',
    requirements: 'Strong conceptual background in calculus, vector algebra, electromagnetism, and previous HSC board question solutions.',
    status: 'active',
    createdAt: '2026-08-15'
  },
  'tuition-olevel-pure-math-gulshan': {
    id: 'tuition-olevel-pure-math-gulshan',
    title: 'Cambridge O Level Pure Math & Chemistry Private Tutor',
    subject: 'Pure Mathematics, Chemistry',
    studentClass: 'O Level / Cambridge IGCSE',
    district: 'Dhaka',
    area: 'Gulshan-2',
    salary: 12000,
    daysPerWeek: 4,
    genderPreference: 'Any (English Medium Background)',
    requirements: 'Familiarity with Cambridge CIE syllabus, past papers 1 & 2 problem-solving, and topical revision sheets.',
    status: 'active',
    createdAt: '2026-08-20'
  },
  'tuition-ssc-english-version-ctg': {
    id: 'tuition-ssc-english-version-ctg',
    title: 'SSC Science English Version Home Tutor',
    subject: 'Physics, Chemistry, General Math',
    studentClass: 'SSC Candidate (Class 10)',
    district: 'Chittagong',
    area: 'Panchlaish',
    salary: 7500,
    daysPerWeek: 3,
    genderPreference: 'Any',
    requirements: 'Fluency in English Medium / English Version NCTB curriculum. Thorough chapter tests and weekly revision.',
    status: 'active',
    createdAt: '2026-08-25'
  },
  'tuition-admission-buet-mirpur': {
    id: 'tuition-admission-buet-mirpur',
    title: 'Engineering Admission Test (BUET/CKRUET) Mentor',
    subject: 'Advanced Mathematics, Physics',
    studentClass: 'University Admission Candidate',
    district: 'Dhaka',
    area: 'Mirpur-10',
    salary: 10000,
    daysPerWeek: 3,
    genderPreference: 'Male (BUET Student preferred)',
    requirements: 'Focus on BUET engineering admission question bank solving, shortcut techniques, and test mock examinations.',
    status: 'active',
    createdAt: '2026-08-28'
  },
  'tuition-class8-all-uttara': {
    id: 'tuition-class8-all-uttara',
    title: 'Class 8 General Math, Science & English Tutor',
    subject: 'General Math, Science, English',
    studentClass: 'Class 8',
    district: 'Dhaka',
    area: 'Uttara Sector 4',
    salary: 6000,
    daysPerWeek: 4,
    genderPreference: 'Female tutor preferred',
    requirements: 'Punctual, friendly and patient mentor for daily homework guidance and school term exam preparations.',
    status: 'active',
    createdAt: '2026-08-30'
  },
  'tuition-alevel-physics-sylhet': {
    id: 'tuition-alevel-physics-sylhet',
    title: 'Edexcel A Level Physics & Further Mathematics Tutor',
    subject: 'Physics, Further Mathematics',
    studentClass: 'A Level',
    district: 'Sylhet',
    area: 'Zindabazar',
    salary: 11000,
    daysPerWeek: 3,
    genderPreference: 'Any',
    requirements: 'Expertise in Edexcel mechanics, waves, and past exam solving with thorough topical worksheets.',
    status: 'active',
    createdAt: '2026-09-01'
  }
};

export default function TuitionDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { currentUser, sendNotification, toggleSavedTuition, bookSession } = useAppStore(
    useShallow((s) => ({
      currentUser: s.currentUser,
      sendNotification: s.sendNotification,
      toggleSavedTuition: s.toggleSavedTuition,
      bookSession: s.bookSession,
    }))
  );
  const [tuition, setTuition] = useState<TuitionData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);
  const [guestSavedIds, setGuestSavedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('edutrack_saved_tuitions_v1');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [applyModalOpen, setApplyModalOpen] = useState<boolean>(false);
  const [applyMessage, setApplyMessage] = useState<string>('');
  const [proposedRate, setProposedRate] = useState<string>('');
  const [submittingApp, setSubmittingApp] = useState<boolean>(false);
  const [selectingTutorId, setSelectingTutorId] = useState<string | null>(null);
  const [appStatusMsg, setAppStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useBackHandler(applyModalOpen, () => setApplyModalOpen(false), 'tuition-detail-apply-modal');

  const tutorCompletion = calculateProfileCompletion(currentUser);
  const tutorMarketplaceAccess = evaluateRoleMarketplaceAccess(currentUser);
  const isIncompleteTutor = currentUser?.role === 'tutor' && !tutorCompletion.isComplete;
  const isTutorMarketplaceBlocked =
    currentUser?.role === 'tutor' && !tutorMarketplaceAccess.allowed;

  const handleNavigateToMissingTutorField = (fieldId?: string | null) => {
    const resolvedField =
      fieldId ||
      tutorMarketplaceAccess.primaryMissingFieldId ||
      tutorCompletion.firstMissingFieldId ||
      'tutor-field-university';
    navigate(`/dashboard/profile?focusField=${encodeURIComponent(resolvedField)}`);
  };

  const isTuitionSaved = Boolean(
    tuition?.id &&
      (currentUser?.savedTuitions
        ? currentUser.savedTuitions.includes(tuition.id)
        : guestSavedIds.includes(tuition.id))
  );

  const handleToggleBookmark = async () => {
    if (!tuition?.id) return;
    await toggleSavedTuition(tuition.id);
    if (!currentUser) {
      setGuestSavedIds((prev) =>
        prev.includes(tuition.id) ? prev.filter((item) => item !== tuition.id) : [...prev, tuition.id]
      );
    }
  };

  useEffect(() => {
    let cancelled = false;
    async function loadTuition() {
      if (!id) {
        setLoading(false);
        return;
      }

      // 1. Check seed directory first
      if (SEED_DIRECTORY[id]) {
        setTuition(SEED_DIRECTORY[id]);
        setLoading(false);
        return;
      }

      let resolvedTuition: TuitionData | null = null;

      // 2. Fetch sanitized public projection via API first, then `public_tuitions/{id}`
      try {
        const res = await fetch(`/api/public/tuitions/${encodeURIComponent(id)}`, {
          headers: { Accept: 'application/json' },
        });
        if (res.ok) {
          const payload = await res.json().catch(() => ({}));
          if (payload?.tuition) {
            const d = payload.tuition;
            resolvedTuition = {
              id: d.id || id,
              title: d.title || `${d.subject} Tuition in ${d.district}`,
              subject: d.subject || 'Academic Subjects',
              studentClass: d.studentClass || 'Standard Class',
              district: d.district || 'Dhaka',
              area: d.area,
              salary: d.salary,
              daysPerWeek: d.daysPerWeek,
              genderPreference: d.genderPreference,
              requirements: d.requirements,
              status: d.status || 'active',
              createdAt: d.createdAt,
              applications: [],
            };
          }
        }
      } catch {
        // Fall through to direct public_tuitions read
      }

      if (!resolvedTuition) {
        try {
          const pubSnap = await getDoc(doc(db, 'public_tuitions', id));
          if (pubSnap.exists()) {
            const data = pubSnap.data();
            resolvedTuition = {
              id: pubSnap.id,
              title: data.title || `${data.subject} Tuition in ${data.district}`,
              subject: data.subject || 'Academic Subjects',
              studentClass: data.studentClass || 'Standard Class',
              district: data.district || 'Dhaka',
              area: data.area,
              salary: data.salary,
              daysPerWeek: data.daysPerWeek,
              genderPreference: data.genderPreference,
              requirements: data.requirements || data.notes,
              status: data.status || 'active',
              createdAt: data.createdAt,
              applications: [],
            };
          }
        } catch {
          // Non-blocking fallback
        }
      }

      // 3. Authenticated enrichment: owner/admin loads full private `tuitions/{id}` + `/applications` subcollection; tutor loads own application subdoc
      if (currentUser?.id && auth.currentUser?.uid === currentUser.id) {
        try {
          const privSnap = await getDoc(doc(db, 'tuitions', id)).catch(() => null);
          if (privSnap?.exists()) {
            const data = privSnap.data();
            const legacyApps = Array.isArray(data.applications) ? data.applications : [];
            const subSnap = await getDocs(collection(db, 'tuitions', id, 'applications')).catch(() => null);
            const appMap = new Map<string, any>();
            for (const la of legacyApps) {
              if (la?.tutorId) appMap.set(String(la.tutorId), la);
            }
            if (subSnap) {
              subSnap.docs.forEach((d) => {
                const subData = d.data();
                appMap.set(String(subData?.tutorId || d.id), { ...subData, id: d.id });
              });
            }
            resolvedTuition = {
              id: privSnap.id,
              studentId: data.studentId,
              title: data.title || `${data.subject} Tuition in ${data.district}`,
              subject: data.subject || 'Academic Subjects',
              studentClass: data.studentClass || 'Standard Class',
              district: data.district || 'Dhaka',
              area: data.area,
              salary: data.salary,
              daysPerWeek: data.daysPerWeek,
              genderPreference: data.genderPreference,
              requirements: data.requirements || data.notes,
              status: data.status || 'active',
              createdAt: data.createdAt,
              applications: Array.from(appMap.values()),
            };
          } else if (currentUser.role === 'tutor') {
            const myAppSnap = await getDoc(doc(db, 'tuitions', id, 'applications', currentUser.id)).catch(() => null);
            if (myAppSnap?.exists() && resolvedTuition) {
              const appData = myAppSnap.data();
              resolvedTuition.applications = [
                {
                  ...(appData as any),
                  tutorId: appData?.tutorId || currentUser.id,
                  createdAt: appData?.createdAt || appData?.appliedAt || new Date().toISOString(),
                },
              ];
            }
          }
        } catch {
          // Non-blocking permission-safe fallback
        }
      }

      if (!cancelled) {
        if (resolvedTuition) {
          setTuition(resolvedTuition);
        } else {
          const formattedTitle = id
            .replace(/^tuition-/, '')
            .split('-')
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' ');

          setTuition({
            id,
            title: `${formattedTitle} Tuition Circular`,
            subject: 'Academic Curriculums',
            studentClass: 'School & College',
            district: 'Dhaka',
            salary: 7000,
            daysPerWeek: 3,
            status: 'active',
            requirements: 'Verified tutor needed with background in relevant curriculum.',
          });
        }
        setLoading(false);
      }
    }

    loadTuition();
    return () => {
      cancelled = true;
    };
  }, [id, currentUser?.id, currentUser?.role]);

  const handleShare = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const [guestApplyModalOpen, setGuestApplyModalOpen] = useState(false);

  const handleApply = () => {
    if (!currentUser) {
      setGuestApplyModalOpen(true);
    } else if (currentUser.role === 'tutor') {
      if (!tutorMarketplaceAccess.allowed) {
        handleNavigateToMissingTutorField(tutorMarketplaceAccess.primaryMissingFieldId);
        return;
      }
      setProposedRate(String(tuition?.salary || currentUser.hourlyRate || 7000));
      setApplyModalOpen(true);
    } else {
      navigate('/dashboard');
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tuition || !currentUser || submittingApp) return;
    if (currentUser.role === 'tutor' && !tutorMarketplaceAccess.allowed) {
      setAppStatusMsg({
        type: 'error',
        text: tutorMarketplaceAccess.messageBn,
      });
      return;
    }
    if (tuition.applications?.some((a) => a.tutorId === currentUser.id)) {
      setAppStatusMsg({
        type: 'error',
        text: 'You have already submitted an application for this tuition circular.',
      });
      return;
    }

    setSubmittingApp(true);
    setAppStatusMsg(null);
    try {
      const nowIso = new Date().toISOString();
      const newApp = {
        tutorId: currentUser.id,
        tutorName: currentUser.name,
        tutorInstitution: currentUser.university || 'Verified Educator',
        tutorSubjects: currentUser.subjects || [],
        tutorIsVerified: Boolean(currentUser.isVerified),
        proposedRate: Number(proposedRate) || tuition.salary || 0,
        message: applyMessage.trim(),
        status: 'submitted',
        createdAt: nowIso,
      };

      if (!SEED_DIRECTORY[tuition.id]) {
        let submittedViaApi = false;
        if (auth.currentUser) {
          try {
            const idToken = await auth.currentUser.getIdToken();
            const res = await fetch(`/api/tuitions/${encodeURIComponent(tuition.id)}/apply`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({
                proposedRate: newApp.proposedRate,
                message: newApp.message,
              }),
            });
            if (res.ok) {
              submittedViaApi = true;
            } else if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 404) {
              const errJson = await res.json().catch(() => ({}));
              throw new Error(errJson?.error || 'Could not submit application.');
            }
          } catch (apiErr: any) {
            if (
              apiErr instanceof Error &&
              !apiErr.message.toLowerCase().includes('fetch') &&
              !apiErr.message.toLowerCase().includes('network')
            ) {
              throw apiErr;
            }
          }
        }

        if (!submittedViaApi) {
          await setDoc(doc(db, 'tuitions', tuition.id, 'applications', currentUser.id), {
            ...newApp,
            id: currentUser.id,
            tuitionId: tuition.id,
            appliedAt: nowIso,
          });
        }

        sendWorkflowEmailNotification({
          eventType: 'tuition_application_received',
          tuitionId: tuition.id,
          idempotencyKey: `app:${tuition.id}:${currentUser.id}`,
          summaryNote: newApp.message,
        }).catch(() => {});
      }

      if (tuition.studentId) {
        sendNotification(
          tuition.studentId,
          'New Tutor Application',
          `${currentUser.name} applied for your "${tuition.title}" tuition circular.`,
          'info'
        ).catch(() => {});
      }

      setTuition((prev) =>
        prev
          ? {
              ...prev,
              applications: [...(prev.applications || []), newApp],
            }
          : prev
      );

      setAppStatusMsg({
        type: 'success',
        text: 'Your application has been submitted! The guardian will review your verified profile and contact you.',
      });
      setTimeout(() => {
        setApplyModalOpen(false);
      }, 1800);
    } catch (err: any) {
      setAppStatusMsg({
        type: 'error',
        text: err.message || 'Could not submit application. Please try again.',
      });
    } finally {
      setSubmittingApp(false);
    }
  };

  const handleSelectTutorForTuition = async (tuitionId: string, targetTutorId: string) => {
    if (!tuition || !currentUser || selectingTutorId) return;
    setSelectingTutorId(targetTutorId);
    try {
      const targetApp = tuition.applications?.find((a) => a.tutorId === targetTutorId);
      const updatedApps = (tuition.applications || []).map((app) =>
        app.tutorId === targetTutorId ? { ...app, status: 'selected' } : app
      );
      if (!SEED_DIRECTORY[tuitionId]) {
        const nowIso = new Date().toISOString();
        let handledByApi = false;
        if (auth.currentUser) {
          try {
            const idToken = await auth.currentUser.getIdToken();
            const res = await fetch(
              `/api/tuitions/${encodeURIComponent(tuitionId)}/applications/${encodeURIComponent(targetTutorId)}/status`,
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${idToken}`,
                },
                body: JSON.stringify({ status: 'selected' }),
              }
            );
            if (res.ok) handledByApi = true;
          } catch {
            // Fall back to direct subcollection write
          }
        }

        if (!handledByApi) {
          await setDoc(
            doc(db, 'tuitions', tuitionId, 'applications', targetTutorId),
            {
              ...(targetApp || {}),
              id: targetTutorId,
              tuitionId,
              tutorId: targetTutorId,
              status: 'selected',
              updatedAt: nowIso,
            },
            { merge: true }
          );
          const docPayload: Record<string, any> = {
            status: 'assigned',
            selectedTutorId: targetTutorId,
            ...(targetApp?.tutorName ? { selectedTutorName: targetApp.tutorName } : {}),
            updatedAt: nowIso,
          };
          await updateDoc(doc(db, 'tuitions', tuitionId), docPayload);
          const pubProj = pickPublicTuitionFields({ ...tuition, ...docPayload }, tuitionId);
          if (pubProj) {
            await setDoc(doc(db, 'public_tuitions', tuitionId), pubProj).catch(() => {});
          }
        }

        try {
          await bookSession({
            studentId: currentUser.id,
            tutorId: targetTutorId,
            subject: tuition.subject,
            scheduledTime: new Date(Date.now() + 86400000).toISOString(),
            duration: 60,
            status: 'scheduled',
            tuitionId,
          });
        } catch {
          // Non-blocking if a scheduled/pending session already exists
        }

        sendWorkflowEmailNotification({
          eventType: 'tuition_confirmed',
          tuitionId,
          targetTutorId,
          idempotencyKey: `hire:${tuitionId}:${targetTutorId}`,
        }).catch(() => {});
      }
      sendNotification(
        targetTutorId,
        'Tuition Application Selected!',
        `Your application for "${tuition.title}" has been selected by the guardian.`,
        'success'
      ).catch(() => {});
      setTuition((prev) => (prev ? { ...prev, applications: updatedApps, status: 'assigned' } : prev));
    } catch (err) {
      console.error('Error selecting tutor for tuition:', err);
    } finally {
      setSelectingTutorId(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B132B] py-10 px-4 sm:px-6 lg:px-8" role="status" aria-label="Loading tuition circular">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="h-9 w-40 rounded-xl edutrack-shimmer" />
          <div className="royal-surface rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="h-7 w-3/4 rounded-full edutrack-shimmer" />
            <div className="flex flex-wrap gap-2.5">
              <div className="h-7 w-28 rounded-full edutrack-shimmer opacity-80" />
              <div className="h-7 w-32 rounded-full edutrack-shimmer opacity-75" />
              <div className="h-7 w-24 rounded-full edutrack-shimmer opacity-70" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-20 rounded-2xl edutrack-shimmer opacity-70" />
              ))}
            </div>
            <div className="space-y-2.5 pt-2">
              <div className="h-3.5 w-full rounded-full edutrack-shimmer opacity-75" />
              <div className="h-3.5 w-4/5 rounded-full edutrack-shimmer opacity-65" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!tuition) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B132B] flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md w-full royal-surface rounded-3xl p-8 sm:p-10">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#0D5BFF] dark:text-blue-400 flex items-center justify-center mx-auto mb-5">
            <BookOpen className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-extrabold font-heading text-[#0B132B] dark:text-white tracking-tight mb-2">
            Tuition Circular Not Found
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-6">
            This tuition circular may have already been filled, closed, or updated by the guardian.
          </p>
          <Link
            to="/"
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-3 rounded-xl bg-[#0D5BFF] hover:bg-[#0B4FE0] text-white text-sm font-bold transition-colors shadow-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            Browse All Tutors &amp; Jobs
          </Link>
        </div>
      </div>
    );
  }

  const seoTitle = `${tuition.title} in ${tuition.district} (${tuition.salary ? `${tuition.salary} BDT/mo` : 'Negotiable'}) | EduTrack Bangladesh`;
  const seoDescription = `Tuition Job in ${tuition.district}: ${tuition.title} for ${tuition.studentClass}. Subjects: ${tuition.subject}. Days: ${tuition.daysPerWeek || 3} days/week. Apply as a verified home tutor on EduTrack BD.`;
  const seoKeywords = `${tuition.title}, tuition in ${tuition.district}, home tutor wanted ${tuition.district}, ${tuition.subject} tutor bd, ssc hsc tuition circular, edutrack tuition jobs`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        "itemListElement": [
          { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://edutrackbd.vercel.app/" },
          { "@type": "ListItem", "position": 2, "name": "Tuitions", "item": "https://edutrackbd.vercel.app/#curriculums" },
          { "@type": "ListItem", "position": 3, "name": tuition.title, "item": `https://edutrackbd.vercel.app/tuitions/${tuition.id}` }
        ]
      },
      {
        "@type": "JobPosting",
        "title": tuition.title,
        "description": seoDescription,
        "identifier": {
          "@type": "PropertyValue",
          "name": "EduTrack Bangladesh",
          "value": tuition.id
        },
        "datePosted": tuition.createdAt || "2026-08-20",
        "validThrough": "2026-12-31",
        "employmentType": "PART_TIME",
        "hiringOrganization": {
          "@type": "Organization",
          "name": "EduTrack Bangladesh",
          "sameAs": "https://edutrackbd.vercel.app",
          "logo": "https://edutrackbd.vercel.app/og-image.png"
        },
        "jobLocation": {
          "@type": "Place",
          "address": {
            "@type": "PostalAddress",
            "addressLocality": tuition.area || tuition.district,
            "addressRegion": tuition.district,
            "addressCountry": "BD"
          }
        },
        "baseSalary": {
          "@type": "MonetaryAmount",
          "currency": "BDT",
          "value": {
            "@type": "QuantitativeValue",
            "value": tuition.salary || 8000,
            "unitText": "MONTH"
          }
        }
      }
    ]
  };

  return (
    <div className="bg-[#F8F9FA] dark:bg-[#0B132B] text-[#0B132B] dark:text-slate-100 font-sans min-h-screen pb-24 selection:bg-[#0D5BFF] selection:text-white">
      <SEOHead
        title={seoTitle}
        description={seoDescription}
        keywords={seoKeywords}
        canonicalUrl={`https://edutrackbd.vercel.app/tuitions/${tuition.id}`}
        ogImage="https://edutrackbd.vercel.app/og-image.png"
        ogType="website"
        noindex={Boolean(SEED_DIRECTORY[tuition.id]) || String(tuition.status || 'active').toLowerCase() !== 'active'}
        jsonLd={jsonLd}
        breadcrumbs={[
          { name: 'Home', url: '/' },
          { name: tuition.title, url: `/tuitions/${tuition.id}` },
        ]}
      />

      {/* Top Banner Navigation */}
      <div className="bg-white dark:bg-[#111A2E] border-b border-slate-100 dark:border-slate-800/80 sticky top-0 z-40 transition-colors">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 hover:text-[#0D5BFF] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Directory</span>
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleBookmark}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                isTuitionSaved
                  ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-[#0D5BFF] dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Bookmark className={`w-3.5 h-3.5 ${isTuitionSaved ? 'fill-[#0D5BFF] text-[#0D5BFF]' : ''}`} />
              <span>{isTuitionSaved ? 'Saved' : 'Save Circular'}</span>
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Share2 className="w-3.5 h-3.5" />}
              <span>{copied ? 'Link Copied' : 'Share Job'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 pt-8">
        
        {/* Verification & Category Badge */}
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-600 dark:text-emerald-400 text-[10px] font-black uppercase tracking-wider">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Verified Tuition Circular</span>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 text-[#0D5BFF] dark:text-blue-400 text-[10px] font-black uppercase tracking-wider">
            <span>{tuition.district} Division</span>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-black uppercase tracking-wider">
            <span>Job ID: {tuition.id}</span>
          </div>
        </div>

        {/* Title Header */}
        <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black font-heading text-[#0B132B] dark:text-white uppercase italic tracking-tight mb-4">
          {tuition.title}
        </h1>

        <div className="flex flex-wrap items-center gap-4 text-xs font-bold text-slate-500 dark:text-slate-400 mb-8 pb-6 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-[#0D5BFF]" />
            <span>{tuition.area ? `${tuition.area}, ` : ''}{tuition.district}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <GraduationCap className="w-4 h-4 text-emerald-500" />
            <span>{tuition.studentClass}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-amber-500" />
            <span>{tuition.subject}</span>
          </div>
        </div>

        {/* Key Metrics Bento Grid */}
        <div className="grid sm:grid-cols-3 gap-4 mb-8">
          
          <div className="bg-white dark:bg-[#111A2E] p-5 rounded-3xl border border-slate-100 dark:border-slate-800/80 shadow-sm">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-500 flex items-center justify-center">
                <DollarSign className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Monthly Remuneration</p>
                <h3 className="text-xl font-black text-[#0B132B] dark:text-white">
                  {tuition.salary ? `${tuition.salary.toLocaleString()} BDT` : 'Negotiable'}
                </h3>
              </div>
            </div>
            <p className="text-[10px] font-semibold text-slate-400">Paid securely via bKash / Bank</p>
          </div>

          <div className="bg-white dark:bg-[#111A2E] p-5 rounded-3xl border border-slate-100 dark:border-slate-800/80 shadow-sm">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-[#0D5BFF] flex items-center justify-center">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Weekly Schedule</p>
                <h3 className="text-xl font-black text-[#0B132B] dark:text-white">
                  {tuition.daysPerWeek || 3} Days / Week
                </h3>
              </div>
            </div>
            <p className="text-[10px] font-semibold text-slate-400">Flexible timings discussed directly</p>
          </div>

          <div className="bg-white dark:bg-[#111A2E] p-5 rounded-3xl border border-slate-100 dark:border-slate-800/80 shadow-sm">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-2xl bg-purple-50 dark:bg-purple-950/40 text-purple-500 flex items-center justify-center">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Tutor Preference</p>
                <h3 className="text-base font-black text-[#0B132B] dark:text-white truncate">
                  {tuition.genderPreference || 'Any Qualified Tutor'}
                </h3>
              </div>
            </div>
            <p className="text-[10px] font-semibold text-slate-400">Admin identity verification required</p>
          </div>

        </div>

        {/* Detailed Description & Curriculum Specifications */}
        <div className="bg-white dark:bg-[#111A2E] rounded-3xl p-6 sm:p-8 border border-slate-100 dark:border-slate-800/80 shadow-sm mb-8 space-y-6">
          <div>
            <h2 className="text-base font-black text-[#0B132B] dark:text-white uppercase tracking-tight flex items-center gap-2 mb-3">
              <Briefcase className="w-4 h-4 text-[#0D5BFF]" />
              <span>Job Requirements & Academic Scope</span>
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-medium">
              {tuition.requirements || 'The student requires consistent, structured academic mentorship in the specified subjects. Regular syllabus tracking, conceptual lectures, homework review, and weekly evaluations will be logged in the EduTrack verified session log.'}
            </p>
          </div>

          <div className="pt-6 border-t border-slate-100 dark:border-slate-800/60">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 mb-3">Included Subjects</h3>
            <div className="flex flex-wrap gap-2">
              {tuition.subject.split(',').map((subj, idx) => (
                <span 
                  key={idx}
                  className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 text-xs font-bold text-[#0B132B] dark:text-white border border-slate-100 dark:border-slate-700/60"
                >
                  {subj.trim()}
                </span>
              ))}
            </div>
          </div>

          <div className="pt-6 border-t border-slate-100 dark:border-slate-800/60 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-500 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-black text-[#0B132B] dark:text-white">EduTrack Zero-Harassment Safety</p>
                <p className="text-[10px] font-medium text-slate-400">All contact info and location transit logs are securely encrypted.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleApply}
              disabled={Boolean(
                (currentUser?.role === 'tutor' &&
                  tuition.applications?.some((a) => a.tutorId === currentUser.id)) ||
                  (currentUser?.role === 'tutor' &&
                    tutorMarketplaceAccess.status === 'restricted_verification_pending')
              )}
              className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-[#0D5BFF] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold tracking-wide shadow-sm transition-colors cursor-pointer"
            >
              {currentUser?.role === 'tutor' &&
              tuition.applications?.some((a) => a.tutorId === currentUser.id)
                ? 'Application Submitted'
                : isIncompleteTutor
                  ? 'Complete Profile to Apply →'
                  : tutorMarketplaceAccess.status === 'restricted_verification_pending'
                    ? 'Verification Pending'
                    : isTutorMarketplaceBlocked
                      ? `${tutorMarketplaceAccess.ctaLabel} →`
                      : currentUser?.role === 'tutor'
                        ? 'Submit Tutor Application →'
                        : 'Apply as Tutor →'}
            </button>
          </div>
        </div>

        {/* Incomplete or Unverified Tutor Gate on Direct Circular Route */}
        {isTutorMarketplaceBlocked && (
          <div className="mb-8">
            <ProfileCompletionGate
              role="tutor"
              completion={tutorCompletion}
              accessEvaluation={tutorMarketplaceAccess}
              onNavigateToField={handleNavigateToMissingTutorField}
              variant="gate"
            />
          </div>
        )}

        {/* Tutor Application Tracker for Logged-in Applicant */}
        {currentUser?.role === 'tutor' &&
          (() => {
            const myApp = tuition.applications?.find((a) => a.tutorId === currentUser.id);
            if (!myApp) return null;
            return (
              <div className="mb-8">
                <ApplicationStatusTracker
                  state={resolveApplicationTrackerState(myApp, {
                    viewerRole: 'tutor',
                    tuitionStatus: tuition.status,
                  })}
                  scheduleLabel={myApp.trialDate ? formatDhakaDateTime(myApp.trialDate) : undefined}
                />
              </div>
            );
          })()}

        {/* Guardian Applicant Review Section (visible to posting guardian or admin) */}
        {tuition.applications && tuition.applications.length > 0 && (currentUser?.id === tuition.studentId || currentUser?.role === 'admin') && (
          <div className="bg-white dark:bg-[#111A2E] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs mb-8">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
              Tutor Applications ({tuition.applications.length})
            </h3>
            <div className="space-y-4">
              {tuition.applications.map((app: any) => (
                <div key={app.tutorId} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <Link to={`/teachers/${app.tutorId}`} className="text-sm font-bold text-[#0D5BFF] hover:underline">
                          {app.tutorName}
                        </Link>
                        {(app.tutorInstitution || app.tutorUniversity) && (
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            • {app.tutorInstitution || app.tutorUniversity}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{app.message}</p>
                      <p className="text-xs font-mono font-semibold text-slate-700 dark:text-slate-300 mt-1 tabular-nums">
                        Proposed Remuneration: ৳{Number(app.proposedRate || tuition.salary || 0).toLocaleString()}/month
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {app.status === 'selected' ? (
                        <span className="px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-semibold border border-emerald-200 dark:border-emerald-800">
                          Selected & Scheduled
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(selectingTutorId)}
                          onClick={() => handleSelectTutorForTuition(tuition.id, app.tutorId)}
                          className="px-4 py-2 rounded-lg bg-[#0B132B] dark:bg-[#0D5BFF] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
                        >
                          {selectingTutorId === app.tutorId ? 'Selecting...' : 'Select Tutor'}
                        </button>
                      )}
                    </div>
                  </div>
                  <ApplicationStatusTracker
                    state={resolveApplicationTrackerState(app, {
                      viewerRole: 'student',
                      tuitionStatus: tuition.status,
                    })}
                    scheduleLabel={app.trialDate ? formatDhakaDateTime(app.trialDate) : undefined}
                    compact
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Student/Parent Notice */}
        <div className="bg-blue-50/60 dark:bg-blue-950/20 rounded-2xl p-6 border border-blue-100 dark:border-blue-900/40 text-center sm:text-left flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-[#0B132B] dark:text-white">Looking for a tutor for your child?</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Create a free guardian profile and browse verified tutors from BUET, DU, Medical, and English Medium backgrounds.
            </p>
          </div>
          <Link
            to="/signup?role=student"
            className="shrink-0 px-5 py-2.5 rounded-xl bg-white dark:bg-[#1E293B] text-[#0D5BFF] dark:text-blue-400 border border-blue-200 dark:border-blue-800 text-xs font-semibold hover:shadow-xs transition-all"
          >
            Register as Guardian
          </Link>
        </div>

        {/* Tutor Application Modal */}
        <ModalPortal
          isOpen={applyModalOpen}
          onClose={() => setApplyModalOpen(false)}
          level="elevated"
          ariaLabel="Apply for Tuition Circular"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[88dvh] overflow-y-auto bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl"
          >
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Apply for Tuition Circular
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {tuition.title} • {tuition.district}
              </p>

              {appStatusMsg && (
                <div className={`mt-4 p-3 rounded-xl text-xs font-medium border ${
                  appStatusMsg.type === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                }`}>
                  {appStatusMsg.text}
                </div>
              )}

              <form onSubmit={handleSubmitApplication} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Proposed Monthly Remuneration (BDT)
                  </label>
                  <input
                    type="number"
                    required
                    min={1000}
                    value={proposedRate}
                    onChange={(e) => setProposedRate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Short Note to Guardian / Student
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={applyMessage}
                    onChange={(e) => setApplyMessage(e.target.value)}
                    placeholder="Briefly highlight your relevant teaching experience, university department, and availability..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setApplyModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingApp}
                    className="px-5 py-2.5 rounded-xl bg-[#0D5BFF] hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {submittingApp ? 'Submitting...' : 'Confirm Application'}
                  </button>
                </div>
              </form>
          </div>
        </ModalPortal>

      </main>

      <GuestSignInModal
        isOpen={guestApplyModalOpen}
        onClose={() => setGuestApplyModalOpen(false)}
        action="apply"
        redirectTo={`/tuitions/${id || ''}`}
      />
    </div>
  );
}
