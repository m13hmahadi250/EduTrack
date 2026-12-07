import React from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  Users,
  BookOpen,
  Lock,
  MapPin,
  ArrowRight,
  GraduationCap,
  CheckCircle2,
} from 'lucide-react';
import SEOHead from '../components/SEOHead';
import AmbientBackground from '../components/AmbientBackground';

export default function About() {
  return (
    <div className="relative min-h-screen bg-[#FCFDFF] dark:bg-[#0B132B] text-[#0B132B] dark:text-slate-100 py-10 sm:py-16 px-4 sm:px-6 lg:px-8 transition-colors">
      <AmbientBackground />
      <SEOHead
        title="About EduTrack Bangladesh | Verified Home & Online Tutoring Platform"
        description="Learn how EduTrack Bangladesh connects students and guardians with admin-verified home and online tutors across Bangladesh through identity review, privacy protection, and transparent tuition management."
        keywords="about EduTrack Bangladesh, verified tutor platform Bangladesh, home tuition safety Bangladesh, এডু ট্র্যাক সম্পর্কে"
        canonicalUrl="https://edutrackbd.vercel.app/about"
        breadcrumbs={[
          { name: 'Home', url: '/' },
          { name: 'About EduTrack', url: '/about' },
        ]}
        jsonLd={{
          '@type': 'AboutPage',
          name: 'About EduTrack Bangladesh',
          url: 'https://edutrackbd.vercel.app/about',
          description:
            'EduTrack Bangladesh is a safety-focused home and online tutoring platform serving students, guardians, and university tutors across Bangladesh.',
        }}
      />

      <main className="relative z-10 max-w-5xl mx-auto space-y-12">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <Link to="/" className="hover:text-[#0D5BFF] transition-colors">Home</Link>
          <span>/</span>
          <span className="text-[#0B132B] dark:text-white">About</span>
        </nav>

        <section className="bg-white dark:bg-[#111A2E] rounded-3xl p-6 sm:p-10 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-5">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-50 dark:bg-blue-950/50 border border-blue-200/70 dark:border-blue-800/60 text-[#0D5BFF] dark:text-blue-400 text-xs font-bold">
            <ShieldCheck className="w-4 h-4" />
            <span>Built for Bangladeshi Families &amp; Educators</span>
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black font-heading text-[#0B132B] dark:text-white tracking-tight leading-tight">
            Safe, Structured Home &amp; Online Tutoring Across Bangladesh
          </h1>

          <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
            EduTrack Bangladesh was built to solve a practical problem faced by families and tutors across Dhaka, Chattogram, Sylhet, Rajshahi, Khulna, and other districts: finding a trustworthy tutor or genuine tuition opportunity without unverified middlemen, fake profiles, or privacy risks.
          </p>

          <p lang="bn" className="font-bn text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
            অভিভাবক, শিক্ষার্থী ও শিক্ষকদের মধ্যে নিরাপদ, স্বচ্ছ এবং যাচাইকৃত টিউশন সংযোগ তৈরি করাই EduTrack Bangladesh-এর মূল লক্ষ্য।
          </p>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-[#111A2E] rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-[#0D5BFF] flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold font-heading text-[#0B132B] dark:text-white">
              Manual Admin Verification for Every Tutor
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Before any tutor appears in public search results or applies to tuition posts, they must complete their academic profile and submit one official identity document — either their National ID (NID) card or their College/University Student ID card — for manual Admin review.
            </p>
            <p lang="bn" className="font-bn text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              প্রতিটি শিক্ষকের প্রোফাইল ও NID অথবা বিশ্ববিদ্যালয়/কলেজের আইডি কার্ড অ্যাডমিন টিম সরাসরি যাচাই করার পরেই তা পাবলিক লিস্টে যুক্ত হয়।
            </p>
          </div>

          <div className="bg-white dark:bg-[#111A2E] rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold font-heading text-[#0B132B] dark:text-white">
              Privacy-First Profiles &amp; Protected Documents
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Verification documents (NID and Student IDs) are stored privately and can only be inspected by authorized EduTrack administrators. Tutor phone numbers and profile photos remain protected until a tuition booking is confirmed.
            </p>
            <p lang="bn" className="font-bn text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              শিক্ষকের ব্যক্তিগত ফোন নম্বর, ঠিকানা ও পরিচয়পত্র কখনোই পাবলিকলি প্রকাশ করা হয় না।
            </p>
          </div>

          <div className="bg-white dark:bg-[#111A2E] rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <BookOpen className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold font-heading text-[#0B132B] dark:text-white">
              All Bangladeshi Curricula Supported
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Whether a student studies in NCTB Bangla Medium, English Version, Cambridge/Edexcel English Medium (O/A Level), Madrasha, or prepares for SSC, HSC, or University Admission tests, EduTrack helps match them with qualified subject educators.
            </p>
          </div>

          <div className="bg-white dark:bg-[#111A2E] rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <MapPin className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold font-heading text-[#0B132B] dark:text-white">
              Nationwide Coverage — Home &amp; Online
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Starting from Chattogram and Dhaka and expanding across all 64 districts of Bangladesh, EduTrack supports both in-person home tuition and live online sessions with digital class logs, trial class requests, and direct messaging.
            </p>
          </div>
        </section>

        <section className="bg-white dark:bg-[#111A2E] rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 space-y-5">
          <h2 className="text-2xl font-black font-heading text-[#0B132B] dark:text-white">
            Who Uses EduTrack Bangladesh?
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 space-y-2">
              <Users className="w-5 h-5 text-[#0D5BFF]" />
              <h3 className="font-bold text-base text-[#0B132B] dark:text-white">Guardians &amp; Parents</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Manage child profiles, post tuition circulars, filter verified tutors by area and budget, schedule trial classes, and monitor class attendance.
              </p>
            </div>
            <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 space-y-2">
              <GraduationCap className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <h3 className="font-bold text-base text-[#0B132B] dark:text-white">Students</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Find subject specialists for Mathematics, Physics, Chemistry, English, ICT, and board exam preparation immediately after signing up.
              </p>
            </div>
            <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 space-y-2">
              <CheckCircle2 className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              <h3 className="font-bold text-base text-[#0B132B] dark:text-white">Verified Tutors</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Build a verified educator profile, apply to matched tuition circulars, manage weekly availability, and log completed classes transparently.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              to="/#find-tutors"
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0D5BFF] hover:bg-blue-700 text-white text-sm font-bold transition-colors"
            >
              <span>Browse Verified Tutors</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/how-it-works"
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[#0B132B] dark:text-white text-sm font-bold transition-colors"
            >
              <span>See How It Works</span>
            </Link>
            <Link
              to="/contact"
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-[#0D5BFF] text-slate-700 dark:text-slate-200 text-sm font-bold transition-colors"
            >
              <span>Contact Support</span>
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
