import React from 'react';
import { Link } from 'react-router-dom';
import { Mail, MapPin, ShieldCheck, MessageSquare, ExternalLink, HelpCircle } from 'lucide-react';
import SEOHead from '../components/SEOHead';
import AmbientBackground from '../components/AmbientBackground';

const OFFICIAL_FACEBOOK_URL =
  'https://www.facebook.com/people/EduTrack-Bangladesh/61593739314956/';

export default function Contact() {
  return (
    <div className="relative min-h-screen bg-[#FCFDFF] dark:bg-[#0B132B] text-[#0B132B] dark:text-slate-100 py-10 sm:py-16 px-4 sm:px-6 lg:px-8 transition-colors">
      <AmbientBackground />
      <SEOHead
        title="Contact EduTrack Bangladesh | Support & Verification Help"
        description="Contact the EduTrack Bangladesh team for guardian support, tutor identity verification inquiries, safety reports, or technical help."
        keywords="contact EduTrack Bangladesh, EduTrack support email, tutor verification support Bangladesh, যোগাযোগ এডু ট্র্যাক"
        canonicalUrl="https://edutrackbd.vercel.app/contact"
        breadcrumbs={[
          { name: 'Home', url: '/' },
          { name: 'Contact', url: '/contact' },
        ]}
        jsonLd={{
          '@type': 'ContactPage',
          name: 'Contact EduTrack Bangladesh',
          url: 'https://edutrackbd.vercel.app/contact',
          mainEntity: {
            '@type': 'EducationalOrganization',
            name: 'EduTrack Bangladesh',
            email: 'm13hmahadi@gmail.com',
            address: {
              '@type': 'PostalAddress',
              addressLocality: 'Chattogram',
              addressCountry: 'BD',
            },
            sameAs: [OFFICIAL_FACEBOOK_URL],
          },
        }}
      />

      <main className="relative z-10 max-w-4xl mx-auto space-y-10">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <Link to="/" className="hover:text-[#0D5BFF] transition-colors">Home</Link>
          <span>/</span>
          <span className="text-[#0B132B] dark:text-white">Contact</span>
        </nav>

        <header className="space-y-3">
          <h1 className="text-3xl sm:text-4xl font-black font-heading text-[#0B132B] dark:text-white tracking-tight">
            Contact EduTrack Bangladesh
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
            Need assistance with tutor verification, guardian bookings, account recovery, or safety reporting? Reach our team directly using our verified channels below.
          </p>
          <p lang="bn" className="font-bn text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
            শিক্ষক ভেরিফিকেশন, টিউশন বুকিং বা অ্যাকাউন্ট সংক্রান্ত যেকোনো সহায়তার জন্য আমাদের অফিসিয়াল ইমেইল অথবা ফেসবুক পেজে যোগাযোগ করুন।
          </p>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-[#111A2E] rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 space-y-4">
            <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-[#0D5BFF] flex items-center justify-center">
              <Mail className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-[#0B132B] dark:text-white">Email Support</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              For account assistance, tutor verification inquiries, or reporting an issue, email us directly with your registered account email.
            </p>
            <a
              href="mailto:m13hmahadi@gmail.com"
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0D5BFF] hover:bg-blue-700 text-white text-sm font-bold transition-colors break-all"
            >
              <Mail className="w-4 h-4 shrink-0" />
              <span>m13hmahadi@gmail.com</span>
            </a>
          </div>

          <div className="bg-white dark:bg-[#111A2E] rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 space-y-4">
            <div className="w-11 h-11 rounded-2xl bg-[#1877F2]/10 text-[#1877F2] dark:text-blue-400 flex items-center justify-center">
              <MessageSquare className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-[#0B132B] dark:text-white">Official Facebook Page</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Follow platform updates and send quick inquiries via the official EduTrack Bangladesh Facebook page.
            </p>
            <a
              href={OFFICIAL_FACEBOOK_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1877F2] hover:bg-blue-700 text-white text-sm font-bold transition-colors"
            >
              <span>Visit Official Facebook Page</span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </a>
          </div>
        </div>

        <section className="bg-white dark:bg-[#111A2E] rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0B132B] dark:text-white">
              <MapPin className="w-4 h-4 text-[#0D5BFF]" />
              <span>Base Location &amp; Service Area</span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Headquartered in Chattogram, Bangladesh — serving students, guardians, and tutors across all 64 districts of Bangladesh for both home and online tuition.
            </p>
          </div>
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0B132B] dark:text-white">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Tutor Verification Inquiries</span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              If your NID or College/University ID is under review, your dashboard updates automatically as soon as an Admin completes verification — no logout needed.
            </p>
          </div>
        </section>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/faq"
            className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[#0B132B] dark:text-white text-sm font-bold transition-colors"
          >
            <HelpCircle className="w-4 h-4" />
            <span>Read Frequently Asked Questions</span>
          </Link>
          <Link
            to="/#find-tutors"
            className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-[#0D5BFF] text-slate-700 dark:text-slate-200 text-sm font-bold transition-colors"
          >
            <span>Browse Verified Tutors</span>
          </Link>
        </div>
      </main>
    </div>
  );
}
