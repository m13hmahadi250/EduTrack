import React, { useEffect, useState, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ShieldCheck,
  MapPin,
  BookOpen,
  ArrowRight,
  GraduationCap,
  CheckCircle2,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import SEOHead from '../components/SEOHead';
import AmbientBackground from '../components/AmbientBackground';
import UserAvatar from '../components/UserAvatar';
import NotFound from './NotFound';
import { sanitizeTutorProfileForViewer } from '../../shared/tutorPrivacy';
import {
  filterPublicTutors,
  formatInstitutionWithLocation,
  formatTeachingModeLabel,
  formatTutorClassesRange,
  formatTutorSubjectsSummary,
  isTutorEligibleForHome,
  isTutorVerified,
} from '../../shared/tutorListing';

interface LandingConfig {
  slug: string;
  title: string;
  h1: string;
  h1Bn: string;
  description: string;
  intro: string;
  introBn: string;
  highlights: string[];
  keywords: string;
  filter: {
    district?: string;
    subject?: string;
    curriculum?: string;
    studentClass?: string;
    tags?: string[];
  };
  homeQueryUrl: string;
}

export const CURATED_LANDING_CONFIGS: Record<string, LandingConfig> = {
  dhaka: {
    slug: 'dhaka',
    title: 'Verified Home Tutors in Dhaka | ঢাকায় যাচাইকৃত গৃহশিক্ষক — EduTrack Bangladesh',
    h1: 'Verified Home & Online Tutors in Dhaka',
    h1Bn: 'ঢাকায় যাচাইকৃত হোম ও অনলাইন গৃহশিক্ষক খুঁজুন',
    description:
      'Find admin-verified home and online tutors across Dhanmondi, Mirpur, Uttara, Gulshan, Banani, Mohammadpur, and Bashundhara in Dhaka for Bangla Medium, English Medium, SSC, HSC, and Admission coaching.',
    intro:
      'Guardians across Dhaka — including Dhanmondi, Mirpur, Uttara, Gulshan, Banani, Bashundhara, and Mohammadpur — use EduTrack Bangladesh to connect with manually verified university tutors for personalized home and online tuition.',
    introBn:
      'ধানমন্ডি, মিরপুর, উত্তরা, গুলশান, বনানী, মোহাম্মদপুর ও বসুন্ধরাসহ ঢাকার সব এলাকার জন্য অ্যাডমিন-যাচাইকৃত গৃহশিক্ষক খুঁজুন।',
    highlights: [
      'Home tutoring and online classes for Class 1–12, SSC, HSC, O/A Level, and Admission.',
      'Every listed tutor passes manual Admin ID verification (NID or University/College ID).',
      'Request a trial class before confirming a monthly tuition schedule.',
    ],
    keywords: 'home tutor dhaka, verified tutor dhanmondi mirpur uttara gulshan, ঢাকা হোম টিউটর, ঢাকা গৃহশিক্ষক',
    filter: { district: 'Dhaka' },
    homeQueryUrl: '/?district=Dhaka#find-tutors',
  },
  chattogram: {
    slug: 'chattogram',
    title: 'Verified Home Tutors in Chattogram | চট্টগ্রামে গৃহশিক্ষক — EduTrack Bangladesh',
    h1: 'Verified Home & Online Tutors in Chattogram',
    h1Bn: 'চট্টগ্রামে যাচাইকৃত হোম ও অনলাইন গৃহশিক্ষক খুঁজুন',
    description:
      'Connect with admin-verified home and online tutors in Chattogram (Chittagong) covering Panchlaish, Nasirabad, Agrabad, Khulshi, Halishahar, Chawkbazar, and GEC for Bangla Medium, English Version, English Medium, SSC, and HSC.',
    intro:
      'Find qualified tutors from leading Chattogram institutions across Panchlaish, Khulshi, Nasirabad, GEC, Agrabad, Halishahar, and Chawkbazar. Compare subjects, academic levels, and teaching modes transparently.',
    introBn:
      'পাঁচলাইশ, নাসিরাবাদ, খুলশী, আগ্রাবাদ, হালিশহর ও চকবাজারসহ চট্টগ্রামের বিভিন্ন এলাকার জন্য যাচাইকৃত গৃহশিক্ষক খুঁজে নিন।',
    highlights: [
      'Matches both "Chattogram" and "Chittagong" area profiles seamlessly.',
      'Supports NCTB Bangla Medium, English Version, Cambridge/Edexcel English Medium, and HSC Science.',
      'Protected contact details until tuition confirmation.',
    ],
    keywords: 'home tutor chattogram, private tutor chittagong, panchlaish tutor, চট্টগ্রাম গৃহশিক্ষক, চট্টগ্রাম টিউশন',
    filter: { district: 'Chattogram' },
    homeQueryUrl: '/?district=Chattogram#find-tutors',
  },
  sylhet: {
    slug: 'sylhet',
    title: 'Verified Home Tutors in Sylhet | সিলেটে গৃহশিক্ষক — EduTrack Bangladesh',
    h1: 'Verified Home & Online Tutors in Sylhet',
    h1Bn: 'সিলেটে যাচাইকৃত হোম ও অনলাইন গৃহশিক্ষক খুঁজুন',
    description:
      'Find admin-verified home and online tutors in Sylhet covering Zindabazar, Amberkhana, Uposhohor, Tilagarh, and Akhalia for school, college, English Medium, and university admission coaching.',
    intro:
      'EduTrack Bangladesh helps Sylhet families across Zindabazar, Amberkhana, Uposhohor, and surrounding areas find identity-verified tutors for Math, Science, English, and board exam preparation.',
    introBn:
      'জিন্দাবাজার, আম্বরখানা, উপশহর ও আখালিয়াসহ সিলেটের শিক্ষার্থীদের জন্য যাচাইকৃত হোম ও অনলাইন টিউটর।',
    highlights: [
      'Verified tutors available for home visits and flexible online sessions.',
      'Covers Class 1–12, SSC, HSC, O/A Level, and Admission test coaching.',
      'Zero hidden guardian registration fees.',
    ],
    keywords: 'home tutor sylhet, sust tutor sylhet, private tutor sylhet, সিলেট গৃহশিক্ষক, সিলেট টিউশন',
    filter: { district: 'Sylhet' },
    homeQueryUrl: '/?district=Sylhet#find-tutors',
  },
  rajshahi: {
    slug: 'rajshahi',
    title: 'Verified Home Tutors in Rajshahi | রাজশাহীতে গৃহশিক্ষক — EduTrack Bangladesh',
    h1: 'Verified Home & Online Tutors in Rajshahi',
    h1Bn: 'রাজশাহীতে যাচাইকৃত হোম ও অনলাইন গৃহশিক্ষক খুঁজুন',
    description:
      'Browse admin-verified home and online tutors in Rajshahi for SSC, HSC Science, Mathematics, English, and Admission coaching on EduTrack Bangladesh.',
    intro:
      'Connect with manually verified university educators in Rajshahi for structured home tutoring, weekly assessments, and online classes across all NCTB and English Version subjects.',
    introBn:
      'রাজশাহী শহর ও আশেপাশের এলাকার শিক্ষার্থীদের জন্য যাচাইকৃত বিশ্ববিদ্যালয় শিক্ষার্থী ও অভিজ্ঞ শিক্ষক।',
    highlights: [
      'Manual admin review of NID or University/College ID before public listing.',
      'Filter by subject, class range, and home/online preference.',
      'Track sessions and homework inside your guardian dashboard.',
    ],
    keywords: 'home tutor rajshahi, ruet ru tutor, private tutor rajshahi, রাজশাহী গৃহশিক্ষক',
    filter: { district: 'Rajshahi' },
    homeQueryUrl: '/?district=Rajshahi#find-tutors',
  },
  khulna: {
    slug: 'khulna',
    title: 'Verified Home Tutors in Khulna | খুলনায় গৃহশিক্ষক — EduTrack Bangladesh',
    h1: 'Verified Home & Online Tutors in Khulna',
    h1Bn: 'খুলনায় যাচাইকৃত হোম ও অনলাইন গৃহশিক্ষক খুঁজুন',
    description:
      'Hire admin-verified home and online tutors in Khulna for Mathematics, Physics, Chemistry, English, SSC, and HSC preparation on EduTrack Bangladesh.',
    intro:
      'Guardians and students in Khulna can search verified educators for school foundation classes, SSC and HSC board exams, and engineering or medical admission preparation.',
    introBn:
      'খুলনার শিক্ষার্থী ও অভিভাবকদের জন্য যাচাইকৃত হোম ও অনলাইন গৃহশিক্ষক খুঁজে নেওয়ার নিরাপদ প্ল্যাটফর্ম।',
    highlights: [
      'Transparent academic credentials and verified status badges.',
      'Trial class scheduling before monthly tuition commitment.',
      'Both home visits and online tuition options.',
    ],
    keywords: 'home tutor khulna, kuet ku tutor, private tutor khulna, খুলনা গৃহশিক্ষক',
    filter: { district: 'Khulna' },
    homeQueryUrl: '/?district=Khulna#find-tutors',
  },
  mathematics: {
    slug: 'mathematics',
    title: 'Verified Mathematics Home & Online Tutors in Bangladesh | গণিত শিক্ষক — EduTrack',
    h1: 'Verified Mathematics Tutors in Bangladesh',
    h1Bn: 'গণিত ও উচ্চতর গণিতের যাচাইকৃত গৃহশিক্ষক খুঁজুন',
    description:
      'Find admin-verified General Math, Higher Mathematics, O/A Level Pure Math, and Calculus tutors across Bangladesh for home and online classes.',
    intro:
      'Strong conceptual clarity in General Mathematics and Higher Mathematics is essential from Class 6 through HSC and O/A Levels. Browse verified math educators who specialize in step-by-step problem solving and board question practice.',
    introBn:
      'সাধারণ গণিত, উচ্চতর গণিত ও ইংলিশ মিডিয়াম পিওর ম্যাথ শেখার জন্য অভিজ্ঞ ও যাচাইকৃত শিক্ষক খুঁজুন।',
    highlights: [
      'Covers Class 1–10 General Math, SSC/HSC Higher Math, and O/A Level Additional & Pure Math.',
      'Regular chapter tests and homework tracking inside EduTrack.',
      'Available for both home tutoring and online whiteboard classes.',
    ],
    keywords: 'math tutor bangladesh, higher math tutor dhaka, home math tutor, গণিত গৃহশিক্ষক, উচ্চতর গণিত শিক্ষক',
    filter: { subject: 'Math' },
    homeQueryUrl: '/?subject=Mathematics#find-tutors',
  },
  science: {
    slug: 'science',
    title: 'Verified Physics, Chemistry & Biology Tutors in Bangladesh | বিজ্ঞান শিক্ষক — EduTrack',
    h1: 'Verified Physics, Chemistry & Biology Tutors',
    h1Bn: 'পদার্থবিজ্ঞান, রসায়ন ও জীববিজ্ঞানের যাচাইকৃত শিক্ষক খুঁজুন',
    description:
      'Connect with verified Physics, Chemistry, Biology, and General Science home & online tutors in Bangladesh for SSC, HSC, and English Medium students.',
    intro:
      'Science subjects require clear conceptual explanations, numerical problem practice, and structured revision before board exams. Explore verified science tutors from engineering, medical, and university backgrounds.',
    introBn:
      'SSC, HSC ও ইংলিশ মিডিয়াম বিজ্ঞান বিভাগের শিক্ষার্থীদের জন্য পদার্থবিজ্ঞান, রসায়ন ও জীববিজ্ঞানের যাচাইকৃত টিউটর।',
    highlights: [
      'Matches Physics, Chemistry, Biology, and General Science specialists.',
      'Ideal for Class 8–10 Science, SSC, HSC Science, and IGCSE/A Level sciences.',
      'Manual admin identity review on every tutor profile.',
    ],
    keywords: 'physics tutor bangladesh, chemistry tutor dhaka, biology home tutor, বিজ্ঞান শিক্ষক, পদার্থবিজ্ঞান গৃহশিক্ষক',
    filter: { tags: ['Physics', 'Chemistry', 'Biology', 'Science'] },
    homeQueryUrl: '/?search=Physics#find-tutors',
  },
  'english-medium': {
    slug: 'english-medium',
    title: 'Verified English Medium (O/A Level) Tutors in Bangladesh | EduTrack Bangladesh',
    h1: 'Verified English Medium (Cambridge & Edexcel) Tutors',
    h1Bn: 'ইংলিশ মিডিয়াম (O/A Level) শিক্ষার্থীদের জন্য যাচাইকৃত শিক্ষক',
    description:
      'Find admin-verified Cambridge IGCSE, O Level, and Edexcel A Level home and online tutors across Dhaka, Chattogram, Sylhet, and Bangladesh.',
    intro:
      'English Medium students following Cambridge CAIE or Pearson Edexcel curricula benefit from tutors experienced with past papers, marking schemes, and topical worksheets. Browse verified English Medium educators on EduTrack.',
    introBn:
      'কেমব্রিজ ও এডেক্সেল সিলেবাস, পাস্ট পেপার সলভিং ও O/A Level পরীক্ষার প্রস্তুতির জন্য যাচাইকৃত গৃহশিক্ষক।',
    highlights: [
      'Covers Primary/Secondary English Medium, IGCSE, O Level, and A Level subjects.',
      'Available across Dhaka, Chattogram, Sylhet, and nationwide online.',
      'Book a trial session to evaluate teaching style and curriculum fluency.',
    ],
    keywords: 'english medium tutor dhaka, o level tutor bangladesh, a level tutor, cambridge edexcel private tutor',
    filter: { curriculum: 'English Medium' },
    homeQueryUrl: '/?search=English%20Medium#find-tutors',
  },
  'ssc-hsc': {
    slug: 'ssc-hsc',
    title: 'Verified SSC & HSC Home Tutors in Bangladesh | SSC ও HSC গৃহশিক্ষক — EduTrack',
    h1: 'Verified SSC & HSC Board Exam Tutors',
    h1Bn: 'SSC ও HSC বোর্ড পরীক্ষার জন্য যাচাইকৃত গৃহশিক্ষক খুঁজুন',
    description:
      'Hire admin-verified home and online tutors for Class 9–10 (SSC) and Class 11–12 (HSC) across Science, Business Studies, and Humanities in Bangladesh.',
    intro:
      'Prepare confidently for SSC and HSC public examinations with structured one-on-one mentoring. Filter verified tutors covering NCTB Bangla Medium and English Version subjects with chapter-wise tests and model questions.',
    introBn:
      'নবম-দশম (SSC) এবং একাদশ-দ্বাদশ (HSC) শ্রেণির বিজ্ঞান, ব্যবসায় শিক্ষা ও মানবিক বিভাগের জন্য অভিজ্ঞ গৃহশিক্ষক।',
    highlights: [
      'Covers Class 9–10 (SSC) and Class 11–12 (HSC) across all NCTB boards.',
      'Dedicated mentors for Math, Physics, Chemistry, Biology, English, ICT, and Accounting.',
      'Digital class logs help guardians monitor attendance and syllabus progress.',
    ],
    keywords: 'ssc tutor bangladesh, hsc tutor dhaka, class 9 10 home tutor, hsc science tutor, এসএসসি এইচএসসি গৃহশিক্ষক',
    filter: { studentClass: 'Class 9 - 10' },
    homeQueryUrl: '/?search=HSC#find-tutors',
  },
  admission: {
    slug: 'admission',
    title: 'University, Medical & Engineering Admission Tutors in Bangladesh | ভর্তি কোচিং টিউটর',
    h1: 'Verified Admission Test Mentors in Bangladesh',
    h1Bn: 'বিশ্ববিদ্যালয়, মেডিকেল ও ইঞ্জিনিয়ারিং ভর্তি প্রস্তুতির যাচাইকৃত মেন্টর',
    description:
      'Find verified one-on-one home and online mentors for BUET/Engineering, Medical, Dhaka University, and public university admission tests across Bangladesh.',
    intro:
      'Personalized admission preparation helps students strengthen weak chapters, practice timed MCQ and written tests, and learn directly from verified mentors studying at top Bangladeshi universities.',
    introBn:
      'ইঞ্জিনিয়ারিং, মেডিকেল ও বিশ্ববিদ্যালয় ভর্তি পরীক্ষার ব্যক্তিগত গাইডলাইন ও মডেল টেস্টের জন্য যাচাইকৃত মেন্টর খুঁজুন।',
    highlights: [
      'One-on-one home and online coaching tailored to target admission units.',
      'Covers Physics, Chemistry, Higher Math, Biology, English, and GK.',
      'Every mentor passes manual Admin identity verification.',
    ],
    keywords: 'admission tutor bangladesh, buet admission mentor, medical admission tutor, du admission coaching tutor',
    filter: { studentClass: 'Admission' },
    homeQueryUrl: '/?search=Admission#find-tutors',
  },
};

export default function TutorDirectoryLanding() {
  const { slug = '' } = useParams<{ slug: string }>();
  const config = CURATED_LANDING_CONFIGS[slug.toLowerCase()];

  const [tutors, setTutors] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTutors = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/public/tutors?limit=150', {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        throw new Error(`Public tutors request failed (${res.status})`);
      }
      const payload = await res.json();
      const rawList: Record<string, any>[] = Array.isArray(payload?.tutors) ? payload.tutors : [];
      const list = rawList
        .map((raw) => sanitizeTutorProfileForViewer(raw, null, []).tutor)
        .filter((t): t is NonNullable<typeof t> => Boolean(t && isTutorEligibleForHome(t)));
      setTutors(list);
    } catch {
      setError('Unable to load verified tutors right now. Please try again in a moment.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (config) {
      loadTutors();
    }
  }, [slug]);

  const matchingTutors = useMemo(() => {
    if (!config) return [];
    const primary = filterPublicTutors(tutors, {
      district: config.filter.district || 'All',
      subject: config.filter.subject || 'All',
      curriculum: config.filter.curriculum || 'All',
      studentClass: config.filter.studentClass || 'All',
      tags: config.filter.tags || [],
    });
    if (config.slug === 'ssc-hsc') {
      const hsc = filterPublicTutors(tutors, { studentClass: 'Class 11 - 12' });
      const seen = new Set(primary.map((t) => t.id));
      for (const item of hsc) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          primary.push(item);
        }
      }
    }
    return primary;
  }, [tutors, config]);

  if (!config) {
    return <NotFound />;
  }

  const canonicalUrl = `https://edutrackbd.vercel.app/tutors/${config.slug}`;
  const otherLinks = Object.values(CURATED_LANDING_CONFIGS).filter((c) => c.slug !== config.slug);

  return (
    <div className="relative min-h-screen bg-[#FCFDFF] dark:bg-[#0B132B] text-[#0B132B] dark:text-slate-100 py-10 sm:py-14 px-4 sm:px-6 lg:px-8 transition-colors">
      <AmbientBackground />
      <SEOHead
        title={config.title}
        description={config.description}
        keywords={config.keywords}
        canonicalUrl={canonicalUrl}
        breadcrumbs={[
          { name: 'Home', url: '/' },
          { name: config.h1, url: `/tutors/${config.slug}` },
        ]}
        jsonLd={{
          '@type': 'CollectionPage',
          name: config.h1,
          description: config.description,
          url: canonicalUrl,
          isPartOf: {
            '@type': 'WebSite',
            name: 'EduTrack Bangladesh',
            url: 'https://edutrackbd.vercel.app/',
          },
        }}
      />

      <main className="relative z-10 max-w-6xl mx-auto space-y-10">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <Link to="/" className="hover:text-[#0D5BFF] transition-colors">Home</Link>
          <span>/</span>
          <span className="text-[#0B132B] dark:text-white">{config.h1}</span>
        </nav>

        <section className="bg-white dark:bg-[#111A2E] rounded-3xl p-6 sm:p-10 border border-slate-200/80 dark:border-slate-800 space-y-5">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-50 dark:bg-blue-950/50 border border-blue-200/70 dark:border-blue-800/60 text-[#0D5BFF] dark:text-blue-400 text-xs font-bold">
            <ShieldCheck className="w-4 h-4" />
            <span>Admin-Verified Educators Only</span>
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl sm:text-4xl font-black font-heading text-[#0B132B] dark:text-white tracking-tight">
              {config.h1}
            </h1>
            <p lang="bn" className="font-bn text-base sm:text-lg font-semibold text-[#0D5BFF] dark:text-blue-400">
              {config.h1Bn}
            </p>
          </div>

          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
            {config.intro}
          </p>
          <p lang="bn" className="font-bn text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-3xl">
            {config.introBn}
          </p>

          <ul className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
            {config.highlights.map((item) => (
              <li
                key={item}
                className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              to={config.homeQueryUrl}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0D5BFF] hover:bg-blue-700 text-white text-sm font-bold transition-colors"
            >
              <span>Open Full Search Filters</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/signup?role=student"
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-[#0D5BFF] text-slate-700 dark:text-slate-200 text-sm font-bold transition-colors"
            >
              <span>Post a Tuition Circular</span>
            </Link>
          </div>
        </section>

        {/* Live Approved Tutors */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl sm:text-2xl font-black font-heading text-[#0B132B] dark:text-white">
                Available Verified Tutors {!loading && `(${matchingTutors.length})`}
              </h2>
              <p lang="bn" className="font-bn text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                অ্যাডমিন অনুমোদিত ও যাচাইকৃত শিক্ষকদের প্রোফাইল দেখুন
              </p>
            </div>
          </div>

          {loading ? (
            <div className="bg-white dark:bg-[#111A2E] rounded-3xl p-12 border border-slate-200/80 dark:border-slate-800 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
              <Loader2 className="w-7 h-7 animate-spin text-[#0D5BFF]" />
              <p className="text-sm font-semibold">Loading verified tutors...</p>
            </div>
          ) : error ? (
            <div className="bg-white dark:bg-[#111A2E] rounded-3xl p-8 border border-slate-200/80 dark:border-slate-800 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{error}</p>
              <p lang="bn" className="font-bn text-xs text-slate-500 dark:text-slate-400">
                এই মুহূর্তে শিক্ষকদের তালিকা লোড করা যায়নি। অনুগ্রহ করে পুনরায় চেষ্টা করুন।
              </p>
              <button
                type="button"
                onClick={loadTutors}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-[#0D5BFF] hover:bg-blue-700 text-white text-xs font-bold cursor-pointer transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry</span>
              </button>
            </div>
          ) : matchingTutors.length === 0 ? (
            <div className="bg-white dark:bg-[#111A2E] rounded-3xl p-8 sm:p-10 border border-slate-200/80 dark:border-slate-800 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center mx-auto">
                <GraduationCap className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-[#0B132B] dark:text-white">
                  No tutors currently listed under this exact filter
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 max-w-lg mx-auto">
                  You can still browse all verified tutors across Bangladesh (including online educators) or post a free tuition circular so matched tutors apply to you directly.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Link
                  to="/#find-tutors"
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0D5BFF] hover:bg-blue-700 text-white text-sm font-bold transition-colors"
                >
                  <span>Browse All Verified Tutors</span>
                </Link>
                <Link
                  to="/signup?role=student"
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-[#0D5BFF] text-slate-700 dark:text-slate-200 text-sm font-bold transition-colors"
                >
                  <span>Post Tuition Requirement</span>
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {matchingTutors.slice(0, 18).map((tutor) => {
                const subjectSummary = formatTutorSubjectsSummary(tutor, 5);
                const institutionLabel = formatInstitutionWithLocation(
                  tutor.university || tutor.uni,
                  tutor.district
                );
                const classRange = formatTutorClassesRange(tutor);
                const modeLabel = formatTeachingModeLabel(tutor.teachingMode || tutor.mode);

                return (
                  <Link
                    key={tutor.id}
                    to={`/teachers/${tutor.id}`}
                    className="bg-white dark:bg-[#111A2E] rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 hover:border-[#0D5BFF]/60 shadow-2xs hover:shadow-sm transition-all flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start gap-3">
                        <UserAvatar
                          src={undefined}
                          locked={true}
                          name={tutor.name || 'Verified Tutor'}
                          className="w-12 h-12 rounded-xl border border-slate-200/70 dark:border-slate-700/80 shrink-0"
                          textClassName="text-sm font-black text-white"
                        />
                        <div className="min-w-0 flex-1">
                          <h3 className="text-[15px] font-semibold text-[#0B132B] dark:text-white leading-snug break-words">
                            {tutor.name || 'Verified Tutor'}
                          </h3>
                          {isTutorVerified(tutor) && (
                            <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0D5BFF] dark:text-blue-400 mt-0.5">
                              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>Verified</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                        <span className="font-medium">{subjectSummary.text}</span>
                        {subjectSummary.moreLabel && (
                          <span className="font-semibold text-[#0D5BFF] dark:text-blue-400">
                            {' '}
                            {subjectSummary.moreLabel}
                          </span>
                        )}
                      </p>

                      {institutionLabel && (
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 line-clamp-2">
                          {institutionLabel}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-[11px]">
                      <span className="font-semibold text-[#0B132B] dark:text-slate-200">{classRange}</span>
                      <span className="font-semibold text-slate-600 dark:text-slate-300 shrink-0">{modeLabel}</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* Internal Cross-Links to Other Curated Directories */}
        <section className="bg-white dark:bg-[#111A2E] rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 space-y-4">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#0D5BFF]" />
            <h2 className="text-lg font-bold text-[#0B132B] dark:text-white">
              Explore More Verified Tutor Directories
            </h2>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {otherLinks.map((item) => (
              <Link
                key={item.slug}
                to={`/tutors/${item.slug}`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-[#0D5BFF] hover:text-[#0D5BFF] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
              >
                <MapPin className="w-3.5 h-3.5 opacity-70" />
                <span>{item.h1.replace(/^Verified\s+/i, '')}</span>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
