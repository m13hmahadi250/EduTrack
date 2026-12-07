import React from 'react';
import { Link } from 'react-router-dom';
import { Compass, Home, Search, HelpCircle, Mail } from 'lucide-react';
import SEOHead from '../components/SEOHead';
import AmbientBackground from '../components/AmbientBackground';

export default function NotFound() {
  return (
    <div className="relative min-h-[calc(100vh-80px)] bg-[#FCFDFF] dark:bg-[#0B132B] text-[#0B132B] dark:text-slate-100 flex items-center justify-center px-4 py-16 transition-colors">
      <AmbientBackground />
      <SEOHead
        title="Page Not Found (404) | EduTrack Bangladesh"
        description="The page you requested could not be found on EduTrack Bangladesh."
        noindex
      />

      <main className="relative z-10 w-full max-w-lg bg-white dark:bg-[#111A2E] rounded-3xl p-8 sm:p-10 border border-slate-200/80 dark:border-slate-800 shadow-sm text-center space-y-5">
        <div className="w-16 h-16 rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-[#0D5BFF] flex items-center justify-center mx-auto">
          <Compass className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-[#0D5BFF]">Error 404</p>
          <h1 className="text-2xl sm:text-3xl font-black font-heading text-[#0B132B] dark:text-white">
            Page Not Found
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            The page you are looking for may have been moved, removed, or the link may be incorrect.
          </p>
          <p lang="bn" className="font-bn text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            দুঃখিত, আপনি যে পেজটি খুঁজছেন তা পাওয়া যায়নি। নিচের লিংকগুলো থেকে সহজেই ফিরে যান।
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Link
            to="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0D5BFF] hover:bg-blue-700 text-white text-sm font-bold transition-colors"
          >
            <Home className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
          <Link
            to="/#find-tutors"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-[#0D5BFF] text-slate-700 dark:text-slate-200 text-sm font-bold transition-colors"
          >
            <Search className="w-4 h-4" />
            <span>Find Tutors</span>
          </Link>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <Link to="/how-it-works" className="hover:text-[#0D5BFF] transition-colors">
            How It Works
          </Link>
          <Link to="/faq" className="inline-flex items-center gap-1 hover:text-[#0D5BFF] transition-colors">
            <HelpCircle className="w-3.5 h-3.5" />
            <span>FAQ</span>
          </Link>
          <Link to="/contact" className="inline-flex items-center gap-1 hover:text-[#0D5BFF] transition-colors">
            <Mail className="w-3.5 h-3.5" />
            <span>Contact Support</span>
          </Link>
        </div>
      </main>
    </div>
  );
}
