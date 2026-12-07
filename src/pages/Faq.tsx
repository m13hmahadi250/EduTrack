import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { HelpCircle, ChevronDown, ChevronUp, ArrowRight } from 'lucide-react';
import SEOHead from '../components/SEOHead';
import AmbientBackground from '../components/AmbientBackground';

interface FaqItem {
  q: string;
  qBn: string;
  a: string;
  aBn: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    q: 'How does tutor verification work on EduTrack Bangladesh?',
    qBn: 'EduTrack Bangladesh-এ শিক্ষক যাচাইকরণ (Verification) কীভাবে হয়?',
    a: 'Every tutor must complete their academic profile and upload one valid identity document — either their National ID (NID) card or their College/University Student ID card. An EduTrack administrator manually inspects the document before approving the tutor for public search and tuition applications.',
    aBn: 'প্রতিটি শিক্ষককে প্রোফাইল সম্পূর্ণ করে NID অথবা বিশ্ববিদ্যালয়/কলেজের আইডি কার্ড—যেকোনো একটি জমা দিতে হয়। অ্যাডমিন টিম সরাসরি যাচাই করে অনুমোদন দেওয়ার পরই শিক্ষকের প্রোফাইল পাবলিক হয়।',
  },
  {
    q: 'Do students or guardians need admin verification before browsing tutors?',
    qBn: 'শিক্ষার্থী বা অভিভাবকদের কি অ্যাডমিন ভেরিফিকেশনের জন্য অপেক্ষা করতে হয়?',
    a: 'No. Students and guardians do not require admin identity verification. Once you register and complete your basic tuition profile, you can browse verified tutors, post tuition circulars, and send requests immediately.',
    aBn: 'না। শিক্ষার্থী বা অভিভাবকদের অ্যাডমিন ভেরিফিকেশনের প্রয়োজন নেই। অ্যাকাউন্ট তৈরি করে প্রয়োজনীয় তথ্য পূরণ করলেই সাথে সাথে যাচাইকৃত শিক্ষক খুঁজতে ও অনুরোধ পাঠাতে পারবেন।',
  },
  {
    q: 'Is EduTrack Bangladesh free to join for guardians and students?',
    qBn: 'অভিভাবক ও শিক্ষার্থীদের জন্য EduTrack ব্যবহার করা কি ফ্রি?',
    a: 'Yes. Searching verified tutors, posting tuition requirements, and shortlisting educators are free for guardians and students with no hidden registration fee.',
    aBn: 'হ্যাঁ, অভিভাবক ও শিক্ষার্থীরা কোনো রেজিস্ট্রেশন ফি ছাড়াই শিক্ষক খুঁজতে এবং টিউশন পোস্ট করতে পারবেন।',
  },
  {
    q: 'Why are tutor phone numbers and profile photos hidden on public pages?',
    qBn: 'পাবলিক প্রোফাইলে শিক্ষকের ফোন নম্বর ও ছবি লক করা থাকে কেন?',
    a: 'To protect personal privacy and prevent spam, EduTrack keeps tutor phone numbers and profile photos protected until a booking is confirmed. Verification documents (NID/Student ID) are strictly private and accessible only to authorized administrators.',
    aBn: 'ব্যক্তিগত গোপনীয়তা ও নিরাপত্তা নিশ্চিত করতে বুকিং কনফার্ম হওয়ার আগ পর্যন্ত শিক্ষকের ফোন নম্বর ও ছবি সুরক্ষিত রাখা হয়।',
  },
  {
    q: 'Can we schedule a trial class before starting a monthly tuition?',
    qBn: 'মাসিক টিউশন শুরু করার আগে কি ট্রায়াল ক্লাস নেওয়া যাবে?',
    a: 'Yes. You can mark a booking request as a trial class directly from an approved tutor profile or from an applicant in your tuition circular dashboard.',
    aBn: 'হ্যাঁ, পছন্দের শিক্ষকের প্রোফাইল বা টিউশন আবেদন থেকে সরাসরি ট্রায়াল ক্লাসের অনুরোধ পাঠানো যায়।',
  },
  {
    q: 'What happens if I sign in with Google without an existing EduTrack account?',
    qBn: 'আগে অ্যাকাউন্ট না থাকলে Google দিয়ে লগইন করলে কী হবে?',
    a: 'EduTrack automatically detects that your Google email is new, notifies you clearly, and guides you through choosing your role (Student, Guardian, or Tutor) and completing your initial account setup.',
    aBn: 'আপনার Google email দিয়ে আগে অ্যাকাউন্ট না থাকলে EduTrack তা শনাক্ত করে আপনাকে স্পষ্ট বার্তা দেখাবে এবং Student, Guardian বা Tutor হিসেবে অ্যাকাউন্ট সেটআপ সম্পন্ন করার সুযোগ দেবে।',
  },
  {
    q: 'Which locations and curricula are supported across Bangladesh?',
    qBn: 'বাংলাদেশের কোন কোন এলাকা ও কারিকুলামের জন্য শিক্ষক পাওয়া যায়?',
    a: 'EduTrack supports home and online tutoring across all 64 districts of Bangladesh—including Dhaka, Chattogram, Sylhet, Rajshahi, and Khulna—for NCTB Bangla Medium, English Version, Cambridge/Edexcel English Medium, Madrasha, SSC, HSC, and Admission coaching.',
    aBn: 'ঢাকা, চট্টগ্রাম, সিলেট, রাজশাহী, খুলনাসহ বাংলাদেশের ৬৪ জেলায় বাংলা মিডিয়াম, ইংলিশ ভার্সন, ইংলিশ মিডিয়াম (O/A Level), SSC, HSC ও ভর্তি পরীক্ষার জন্য হোম ও অনলাইন টিউটর পাওয়া যায়।',
  },
];

export default function Faq() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="relative min-h-screen bg-[#FCFDFF] dark:bg-[#0B132B] text-[#0B132B] dark:text-slate-100 py-10 sm:py-16 px-4 sm:px-6 lg:px-8 transition-colors">
      <AmbientBackground />
      <SEOHead
        title="Frequently Asked Questions (FAQ) | EduTrack Bangladesh"
        description="Answers to common questions about EduTrack Bangladesh tutor verification, student and guardian registration, trial classes, privacy rules, and nationwide home/online tutoring."
        keywords="EduTrack FAQ, home tutor Bangladesh questions, tutor NID verification FAQ, টিউশন প্রশ্ন উত্তর"
        canonicalUrl="https://edutrackbd.vercel.app/faq"
        breadcrumbs={[
          { name: 'Home', url: '/' },
          { name: 'FAQ', url: '/faq' },
        ]}
        jsonLd={{
          '@type': 'FAQPage',
          mainEntity: FAQ_ITEMS.map((item) => ({
            '@type': 'Question',
            name: item.q,
            acceptedAnswer: {
              '@type': 'Answer',
              text: item.a,
            },
          })),
        }}
      />

      <main className="relative z-10 max-w-4xl mx-auto space-y-10">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <Link to="/" className="hover:text-[#0D5BFF] transition-colors">Home</Link>
          <span>/</span>
          <span className="text-[#0B132B] dark:text-white">FAQ</span>
        </nav>

        <header className="space-y-3">
          <h1 className="text-3xl sm:text-4xl font-black font-heading text-[#0B132B] dark:text-white tracking-tight">
            Frequently Asked Questions
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
            Everything guardians, students, and tutors need to know about verification, privacy, bookings, and teaching on EduTrack Bangladesh.
          </p>
          <p lang="bn" className="font-bn text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            অভিভাবক, শিক্ষার্থী ও শিক্ষকদের সাধারণ প্রশ্নগুলোর স্পষ্ট ও নির্ভরযোগ্য উত্তর।
          </p>
        </header>

        <section className="space-y-3.5" aria-label="Questions and Answers">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div
                key={item.q}
                className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#111A2E] overflow-hidden transition-colors"
              >
                <button
                  type="button"
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full min-h-[60px] px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5BFF]"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <HelpCircle className="w-5 h-5 text-[#0D5BFF] shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <h2 className="text-sm sm:text-base font-bold text-[#0B132B] dark:text-white leading-snug">
                        {item.q}
                      </h2>
                      <p lang="bn" className="font-bn text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        {item.qBn}
                      </p>
                    </div>
                  </div>
                  <span className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                    {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </span>
                </button>
                {isOpen && (
                  <div className="px-5 sm:px-6 pb-5 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{item.a}</p>
                    <p lang="bn" className="font-bn text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {item.aBn}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </section>

        <div className="bg-white dark:bg-[#111A2E] rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-[#0B132B] dark:text-white">Still have a question?</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Reach out to our team directly or browse verified tutors across Bangladesh.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/contact"
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0D5BFF] hover:bg-blue-700 text-white text-sm font-bold transition-colors"
            >
              <span>Contact Support</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/#find-tutors"
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-[#0D5BFF] text-slate-700 dark:text-slate-200 text-sm font-bold transition-colors"
            >
              <span>Find Tutors</span>
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
