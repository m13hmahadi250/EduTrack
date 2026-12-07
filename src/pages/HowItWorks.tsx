import React from 'react';
import { Link } from 'react-router-dom';
import {
  UserPlus,
  Search,
  CalendarCheck,
  ShieldCheck,
  FileCheck2,
  Briefcase,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import SEOHead from '../components/SEOHead';
import AmbientBackground from '../components/AmbientBackground';

const STUDENT_STEPS = [
  {
    icon: UserPlus,
    title: '1. Register as Student or Guardian',
    bn: 'শিক্ষার্থী বা অভিভাবক হিসেবে অ্যাকাউন্ট তৈরি করুন',
    desc: 'Create an account with email or Google. Students and guardians do not need admin identity approval — once your basic profile is complete, you can start browsing immediately.',
  },
  {
    icon: Search,
    title: '2. Filter Verified Tutors or Post a Tuition Circular',
    bn: 'বিষয়, শ্রেণি ও জেলা অনুযায়ী যাচাইকৃত শিক্ষক খুঁজুন',
    desc: 'Filter approved tutors by district, area, subject, class level, curriculum, and expected salary — or post a tuition requirement so verified tutors can apply.',
  },
  {
    icon: CalendarCheck,
    title: '3. Request a Trial Class & Confirm Schedule',
    bn: 'ট্রায়াল ক্লাস বুক করুন এবং সময়সূচি নিশ্চিত করুন',
    desc: 'Send a trial or regular tuition request. Once confirmed, full contact details and session tracking tools unlock directly inside your dashboard.',
  },
];

const TUTOR_STEPS = [
  {
    icon: UserPlus,
    title: '1. Complete Your Academic & Teaching Profile',
    bn: 'আপনার শিক্ষাগত যোগ্যতা ও পড়ানোর তথ্য পূরণ করুন',
    desc: 'Add your university or institution, department, subjects, classes taught, teaching areas, teaching mode (Home/Online), and weekly availability.',
  },
  {
    icon: FileCheck2,
    title: '2. Submit One Valid ID Document for Admin Review',
    bn: 'NID অথবা বিশ্ববিদ্যালয়/কলেজের আইডি কার্ড—যেকোনো একটি জমা দিন',
    desc: 'Upload either your National ID (NID) card or your College/University Student ID card. Your document stays private and is reviewed by the EduTrack Admin team.',
  },
  {
    icon: ShieldCheck,
    title: '3. Get Approved & Unlock Tuition Opportunities',
    bn: 'অ্যাডমিন অনুমোদনের পর টিউশনে আবেদন শুরু করুন',
    desc: 'Once approved by an admin, your verified badge activates automatically in real time — making your profile discoverable to guardians and unlocking tuition circular applications.',
  },
];

export default function HowItWorks() {
  return (
    <div className="relative min-h-screen bg-[#FCFDFF] dark:bg-[#0B132B] text-[#0B132B] dark:text-slate-100 py-10 sm:py-16 px-4 sm:px-6 lg:px-8 transition-colors">
      <AmbientBackground />
      <SEOHead
        title="How EduTrack Bangladesh Works | For Guardians, Students & Tutors"
        description="Step-by-step guide to finding verified home tutors or getting verified as a tutor on EduTrack Bangladesh. Learn about One-Document verification, trial classes, and tuition requests."
        keywords="how EduTrack works, tutor verification process Bangladesh, hire home tutor steps, কিভাবে শিক্ষক খুঁজবেন"
        canonicalUrl="https://edutrackbd.vercel.app/how-it-works"
        breadcrumbs={[
          { name: 'Home', url: '/' },
          { name: 'How It Works', url: '/how-it-works' },
        ]}
        jsonLd={{
          '@type': 'HowTo',
          name: 'How to Find a Verified Tutor on EduTrack Bangladesh',
          description:
            'Register as a student or guardian, search verified tutors by location and subject, and schedule a trial or monthly tuition.',
          step: STUDENT_STEPS.map((s, i) => ({
            '@type': 'HowToStep',
            position: i + 1,
            name: s.title,
            text: s.desc,
          })),
        }}
      />

      <main className="relative z-10 max-w-5xl mx-auto space-y-12">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <Link to="/" className="hover:text-[#0D5BFF] transition-colors">Home</Link>
          <span>/</span>
          <span className="text-[#0B132B] dark:text-white">How It Works</span>
        </nav>

        <header className="space-y-4">
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black font-heading text-[#0B132B] dark:text-white tracking-tight">
            How EduTrack Bangladesh Works
          </h1>
          <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-3xl leading-relaxed">
            A clear, safety-first workflow designed separately for Students &amp; Guardians looking for reliable educators, and Tutors looking for verified tuition opportunities.
          </p>
          <p lang="bn" className="font-bn text-sm text-slate-600 dark:text-slate-400 max-w-3xl leading-relaxed">
            অভিভাবক ও শিক্ষার্থীদের জন্য সহজ শিক্ষক খোঁজার প্রক্রিয়া এবং শিক্ষকদের জন্য স্বচ্ছ যাচাইকরণ ধাপসমূহ।
          </p>
        </header>

        {/* For Students & Guardians */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl font-black font-heading text-[#0B132B] dark:text-white">
                For Students &amp; Guardians
              </h2>
              <p lang="bn" className="font-bn text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                শিক্ষার্থী ও অভিভাবকদের জন্য — কোনো অ্যাডমিন ভেরিফিকেশনের অপেক্ষা ছাড়াই দ্রুত শুরু করুন
              </p>
            </div>
            <Link
              to="/signup?role=student"
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-[#0D5BFF] hover:bg-blue-700 text-white text-xs font-bold transition-colors"
            >
              <span>Join as Student / Guardian</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {STUDENT_STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.title}
                  className="bg-white dark:bg-[#111A2E] rounded-3xl p-6 border border-slate-200/80 dark:border-slate-800 space-y-3"
                >
                  <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-[#0D5BFF] flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-bold text-[#0B132B] dark:text-white">{step.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{step.desc}</p>
                  <p lang="bn" className="font-bn text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {step.bn}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* For Tutors */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl font-black font-heading text-[#0B132B] dark:text-white">
                For Tutors &amp; Educators
              </h2>
              <p lang="bn" className="font-bn text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                শিক্ষকদের জন্য — প্রোফাইল সম্পূর্ণ করে NID বা স্টুডেন্ট আইডি দিয়ে অ্যাডমিন অনুমোদন নিন
              </p>
            </div>
            <Link
              to="/signup?role=tutor"
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition-colors"
            >
              <Briefcase className="w-4 h-4" />
              <span>Register as Tutor</span>
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {TUTOR_STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.title}
                  className="bg-white dark:bg-[#111A2E] rounded-3xl p-6 border border-slate-200/80 dark:border-slate-800 space-y-3"
                >
                  <div className="w-11 h-11 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-bold text-[#0B132B] dark:text-white">{step.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{step.desc}</p>
                  <p lang="bn" className="font-bn text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {step.bn}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Key Trust Notes */}
        <section className="bg-white dark:bg-[#111A2E] rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 space-y-4">
          <h2 className="text-xl font-bold font-heading text-[#0B132B] dark:text-white">
            Important Safety &amp; Privacy Rules
          </h2>
          <ul className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <span>Completing a tutor profile alone does not make a tutor public — manual Admin approval of the submitted NID or College/University ID is required.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <span>Tutor contact details and full profile photos stay locked until a booking is officially confirmed, protecting both families and educators.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <span>Questions? Visit our <Link to="/faq" className="text-[#0D5BFF] font-semibold hover:underline">FAQ page</Link> or <Link to="/contact" className="text-[#0D5BFF] font-semibold hover:underline">Contact Support</Link>.</span>
            </li>
          </ul>
        </section>
      </main>
    </div>
  );
}
