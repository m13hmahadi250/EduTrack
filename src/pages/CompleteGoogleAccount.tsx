import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  GraduationCap,
  Users,
  BookOpen,
  AlertCircle,
  CheckCircle2,
  LogOut,
  Loader2,
  Sparkles,
} from 'lucide-react';
import {
  useAppStore,
  consumePostLoginDestination,
  GOOGLE_NEW_ACCOUNT_BANGLA_NOTICE,
} from '../store';
import SEOHead from '../components/SEOHead';
import AmbientBackground from '../components/AmbientBackground';
import {
  AuthWhatsAppSupportCard,
  AuthTrustFooter,
} from '../components/AuthWhatsAppSupportCard';
import {
  createApiError,
  formatUserFriendlyError,
  parseApiResponse,
} from '../lib/errorMonitoring';
import { normalizeBdPhoneDetails } from '../../shared/phoneValidation';
import { BANGLADESH_DISTRICTS } from '../data/bangladeshData';
import { AVAILABLE_SUBJECTS, AVAILABLE_CLASSES } from '../constants';

const QUICK_SUBJECTS = AVAILABLE_SUBJECTS.slice(0, 14);
const QUICK_CLASSES = AVAILABLE_CLASSES.slice(0, 12);

export default function CompleteGoogleAccount() {
  const navigate = useNavigate();
  const pendingGoogleOnboarding = useAppStore((s) => s.pendingGoogleOnboarding);
  const currentUser = useAppStore((s) => s.currentUser);
  const completeGoogleOnboarding = useAppStore((s) => s.completeGoogleOnboarding);
  const cancelGoogleOnboarding = useAppStore((s) => s.cancelGoogleOnboarding);

  const initialRole: 'student' | 'guardian' | 'tutor' =
    pendingGoogleOnboarding?.preselectedRole === 'tutor'
      ? 'tutor'
      : pendingGoogleOnboarding?.preselectedAccountType === 'guardian'
        ? 'guardian'
        : 'student';

  const [selectedRole, setSelectedRole] = useState<'student' | 'guardian' | 'tutor'>(initialRole);
  const [name, setName] = useState(pendingGoogleOnboarding?.name || '');
  const [phone, setPhone] = useState('');
  const [district, setDistrict] = useState('');
  const [area, setArea] = useState('');

  // Student / Guardian fields
  const [school, setSchool] = useState('');
  const [studentClass, setStudentClass] = useState('');
  const [curriculum, setCurriculum] = useState('Bangla Medium');
  const [childName, setChildName] = useState('');

  // Tutor fields
  const [university, setUniversity] = useState('');
  const [course, setCourse] = useState('');
  const [teachingMode, setTeachingMode] = useState<'Home Tutoring' | 'Online Tutoring' | 'Home & Online'>('Home & Online');
  const [hourlyRate, setHourlyRate] = useState('');
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  const [customSubject, setCustomSubject] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (currentUser && !pendingGoogleOnboarding) {
      navigate('/dashboard', { replace: true });
    } else if (!currentUser && !pendingGoogleOnboarding) {
      navigate('/login', { replace: true });
    }
  }, [currentUser, pendingGoogleOnboarding, navigate]);

  if (!pendingGoogleOnboarding) {
    return null;
  }

  const toggleItem = (list: string[], value: string, setter: (next: string[]) => void) => {
    if (list.includes(value)) {
      setter(list.filter((item) => item !== value));
    } else {
      setter([...list, value]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    const cleanName = name.trim();
    const phoneNorm = normalizeBdPhoneDetails(phone);
    const cleanDistrict = district.trim();
    const cleanArea = area.trim();

    if (!cleanName) {
      setError('Please enter your full name.');
      return;
    }
    if (!phoneNorm.valid) {
      setError(phoneNorm.error || 'Please enter a valid Bangladeshi mobile number (e.g. 017XXXXXXXX).');
      return;
    }
    if (!cleanDistrict) {
      setError('Please select your district.');
      return;
    }

    const extraSubjects = customSubject
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const mergedSubjects = Array.from(new Set([...selectedSubjects, ...extraSubjects]));

    if (selectedRole === 'tutor') {
      if (!university.trim()) {
        setError('Please enter your university or college name.');
        return;
      }
      if (mergedSubjects.length === 0) {
        setError('Please select or enter at least one teaching subject.');
        return;
      }
      if (selectedClasses.length === 0) {
        setError('Please select at least one class level you teach.');
        return;
      }
    } else {
      if (!studentClass.trim()) {
        setError('Please select the student class / grade.');
        return;
      }
      if (mergedSubjects.length === 0) {
        setError('Please select or enter at least one required subject.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const checkRes = await fetch('/api/auth/validate-registration', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: pendingGoogleOnboarding.email,
          phone: phoneNorm.local11,
          checkEmail: true,
          checkPhone: true,
          checkPassword: false,
        }),
      });
      const { data: checkData, status: checkStatus } = await parseApiResponse(checkRes);
      if (!checkRes.ok || checkData?.valid === false) {
        setError(
          checkData?.error ||
            formatUserFriendlyError(createApiError(checkData, checkStatus), 'signup')
        );
        setSubmitting(false);
        return;
      }

      const createdUser = await completeGoogleOnboarding({
        selectedRole,
        name: cleanName,
        phone: phoneNorm.local11,
        district: cleanDistrict,
        area: cleanArea,
        thana: cleanArea,
        school: school.trim(),
        studentClass: studentClass.trim(),
        curriculum,
        childName: childName.trim(),
        university: university.trim(),
        course: course.trim(),
        subjects: mergedSubjects,
        classes: selectedClasses,
        teachingMode,
        hourlyRate: hourlyRate ? Number(hourlyRate) : undefined,
      });

      const dest = consumePostLoginDestination(pendingGoogleOnboarding.destinationPath || '/dashboard');
      if (createdUser.role === 'tutor') {
        navigate('/dashboard/profile', { replace: true });
      } else {
        navigate(dest, { replace: true });
      }
    } catch (err: any) {
      console.error('Complete Google onboarding error:', err);
      setError(formatUserFriendlyError(err, 'signup'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-[calc(100vh-80px)] bg-transparent py-8 sm:py-12 px-4 sm:px-6 lg:px-8 flex items-center justify-center">
      <AmbientBackground variant="auth" />
      <SEOHead
        title="Complete Your EduTrack Account Setup | EduTrack Bangladesh"
        description="Choose your role and finish setting up your EduTrack Bangladesh profile."
        canonicalUrl="https://edutrackbd.vercel.app/complete-account"
        noindex
      />

      <div className="relative z-10 w-full max-w-2xl royal-surface rounded-3xl shadow-[0_26px_70px_-24px_rgba(13,91,255,0.22)] dark:shadow-[0_32px_80px_-24px_rgba(2,6,23,0.88)] p-5 sm:p-9 space-y-6">
        {/* Clear New-Account / Missing-Profile Notice Banner */}
        <div
          data-testid="google-onboarding-notice"
          className="rounded-2xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/70 p-4 sm:p-5 space-y-2"
        >
          <div className="flex items-start gap-3">
            <Sparkles className="w-5 h-5 text-[#0D5BFF] shrink-0 mt-0.5" />
            <div className="space-y-1.5 min-w-0">
              <p
                lang="bn"
                className="font-bn text-sm sm:text-[15px] font-bold text-[#0B132B] dark:text-white leading-relaxed"
              >
                {GOOGLE_NEW_ACCOUNT_BANGLA_NOTICE}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {pendingGoogleOnboarding.isMissingProfileRecovery
                  ? `Signed in with ${pendingGoogleOnboarding.email}. Your EduTrack profile setup was incomplete — finish the details below to activate your account without creating a duplicate.`
                  : `Signed in with ${pendingGoogleOnboarding.email}. Choose your role (Student, Guardian, or Tutor) and complete your details below to get started.`}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-black font-heading text-[#0B132B] dark:text-white">
              Complete Account Setup
            </h1>
            <p lang="bn" className="font-bn text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              আপনার ভূমিকা নির্বাচন করে প্রয়োজনীয় তথ্য পূরণ করুন
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await cancelGoogleOnboarding();
              navigate('/login', { replace: true });
            }}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:border-rose-300 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Switch Account</span>
          </button>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Role Selector — strictly Student, Guardian, or Tutor (never Admin) */}
          <div className="space-y-2.5">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Select Your Role / আপনার ধরন নির্বাচন করুন *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  id: 'student' as const,
                  title: 'Student',
                  bn: 'শিক্ষার্থী',
                  desc: 'Find verified tutors',
                  icon: BookOpen,
                },
                {
                  id: 'guardian' as const,
                  title: 'Guardian / Parent',
                  bn: 'অভিভাবক',
                  desc: 'Hire tutor for your child',
                  icon: Users,
                },
                {
                  id: 'tutor' as const,
                  title: 'Tutor / Teacher',
                  bn: 'গৃহশিক্ষক',
                  desc: 'Teach & apply to tuitions',
                  icon: GraduationCap,
                },
              ].map((item) => {
                const Icon = item.icon;
                const active = selectedRole === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedRole(item.id)}
                    className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer space-y-1.5 ${
                      active
                        ? 'border-[#0D5BFF] bg-blue-50/70 dark:bg-blue-950/40 shadow-xs'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Icon className={`w-5 h-5 ${active ? 'text-[#0D5BFF]' : 'text-slate-500'}`} />
                      {active && <CheckCircle2 className="w-4 h-4 text-[#0D5BFF]" />}
                    </div>
                    <div className="text-sm font-bold text-[#0B132B] dark:text-white">{item.title}</div>
                    <div lang="bn" className="font-bn text-xs font-semibold text-[#0D5BFF] dark:text-blue-400">
                      {item.bn}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Basic Information */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Full Name / পূর্ণ নাম *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your full name"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0B132B] dark:text-white focus:border-[#0D5BFF] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Mobile Number / মোবাইল নম্বর *
              </label>
              <input
                type="tel"
                required
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                onBlur={() => {
                  const norm = normalizeBdPhoneDetails(phone);
                  if (norm.valid) setPhone(norm.local11);
                }}
                placeholder="01XXXXXXXXX or +8801XXXXXXXXX"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0B132B] dark:text-white focus:border-[#0D5BFF] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                District / জেলা *
              </label>
              <select
                required
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0B132B] dark:text-white focus:border-[#0D5BFF] focus:outline-none"
              >
                <option value="">Select district</option>
                {BANGLADESH_DISTRICTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Area / Thana (এলাকা / থানা)
              </label>
              <input
                type="text"
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="e.g. Dhanmondi, Panchlaish, Zindabazar"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0B132B] dark:text-white focus:border-[#0D5BFF] focus:outline-none"
              />
            </div>
          </div>

          {/* Role-Specific Fields */}
          {selectedRole !== 'tutor' ? (
            <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {selectedRole === 'guardian' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Child / Student Name (শিক্ষার্থীর নাম)
                    </label>
                    <input
                      type="text"
                      value={childName}
                      onChange={(e) => setChildName(e.target.value)}
                      placeholder="Student's name"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0B132B] dark:text-white focus:border-[#0D5BFF] focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Class / Academic Level *
                  </label>
                  <select
                    required
                    value={studentClass}
                    onChange={(e) => setStudentClass(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0B132B] dark:text-white focus:border-[#0D5BFF] focus:outline-none"
                  >
                    <option value="">Select class</option>
                    {AVAILABLE_CLASSES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    School / College
                  </label>
                  <input
                    type="text"
                    value={school}
                    onChange={(e) => setSchool(e.target.value)}
                    placeholder="School or college name"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0B132B] dark:text-white focus:border-[#0D5BFF] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Curriculum / Medium
                  </label>
                  <select
                    value={curriculum}
                    onChange={(e) => setCurriculum(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0B132B] dark:text-white focus:border-[#0D5BFF] focus:outline-none"
                  >
                    <option value="Bangla Medium">Bangla Medium (NCTB)</option>
                    <option value="English Version">English Version</option>
                    <option value="English Medium">English Medium (Cambridge/Edexcel)</option>
                    <option value="Madrasha">Madrasha</option>
                  </select>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    University / College *
                  </label>
                  <input
                    type="text"
                    required
                    value={university}
                    onChange={(e) => setUniversity(e.target.value)}
                    placeholder="e.g. Dhaka University, BUET, CU, IIUC"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0B132B] dark:text-white focus:border-[#0D5BFF] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Department / Major
                  </label>
                  <input
                    type="text"
                    value={course}
                    onChange={(e) => setCourse(e.target.value)}
                    placeholder="e.g. CSE, Physics, Mathematics"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0B132B] dark:text-white focus:border-[#0D5BFF] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Teaching Mode
                  </label>
                  <select
                    value={teachingMode}
                    onChange={(e) => setTeachingMode(e.target.value as any)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0B132B] dark:text-white focus:border-[#0D5BFF] focus:outline-none"
                  >
                    <option value="Home & Online">Home &amp; Online</option>
                    <option value="Home Tutoring">Home Tutoring</option>
                    <option value="Online Tutoring">Online Tutoring</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Expected Monthly Salary (BDT)
                  </label>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={hourlyRate}
                    onChange={(e) => setHourlyRate(e.target.value)}
                    placeholder="e.g. 6000"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0B132B] dark:text-white focus:border-[#0D5BFF] focus:outline-none"
                  />
                </div>
              </div>

              {/* Classes Taught */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Classes You Teach *
                </label>
                <div className="flex flex-wrap gap-2">
                  {QUICK_CLASSES.map((cls) => {
                    const active = selectedClasses.includes(cls);
                    return (
                      <button
                        key={cls}
                        type="button"
                        onClick={() => toggleItem(selectedClasses, cls, setSelectedClasses)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#0D5BFF] border-[#0D5BFF] text-white'
                            : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-[#0D5BFF]'
                        }`}
                      >
                        {cls}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 p-3.5 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">Admin Verification Step Next: </span>
                  After completing setup, upload either your NID or College/University ID in your Tutor Profile for Admin approval before applying to tuitions.
                </div>
              </div>
            </div>
          )}

          {/* Subjects Selection (Shared) */}
          <div className="space-y-2.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              {selectedRole === 'tutor' ? 'Subjects You Teach *' : 'Subjects Needed *'}
            </label>
            <div className="flex flex-wrap gap-2">
              {QUICK_SUBJECTS.map((subj) => {
                const active = selectedSubjects.includes(subj);
                return (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => toggleItem(selectedSubjects, subj, setSelectedSubjects)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0D5BFF] border-[#0D5BFF] text-white'
                        : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-[#0D5BFF]'
                    }`}
                  >
                    {subj}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              value={customSubject}
              onChange={(e) => setCustomSubject(e.target.value)}
              placeholder="Other subjects (comma-separated, optional)"
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0B132B] dark:text-white focus:border-[#0D5BFF] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] py-3.5 bg-[#0D5BFF] hover:bg-blue-700 text-white rounded-xl text-sm font-bold uppercase tracking-wider transition-all shadow-lg shadow-[#0d5bff]/25 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Completing Setup...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Complete Account Setup</span>
              </>
            )}
          </button>
        </form>

        <AuthWhatsAppSupportCard />
        <AuthTrustFooter />
      </div>
    </div>
  );
}
