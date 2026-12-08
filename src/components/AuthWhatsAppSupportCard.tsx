import React from 'react';
import { ShieldCheck } from 'lucide-react';

export const EDUTRACK_WHATSAPP_SUPPORT_NAME = 'EduTrack Bangladesh';
export const EDUTRACK_WHATSAPP_SUPPORT_URL = 'https://wa.me/message/AV6U6EXLFGRPJ1';

export function WhatsAppIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M16.004 3.2C8.94 3.2 3.2 8.94 3.2 16.004c0 2.26.59 4.466 1.712 6.41L3.09 28.91l6.654-1.745a12.75 12.75 0 0 0 6.26 1.635h.006c7.06 0 12.8-5.74 12.8-12.796 0-3.418-1.33-6.632-3.748-9.05A12.72 12.72 0 0 0 16.004 3.2Zm0 23.43h-.005a10.61 10.61 0 0 1-5.412-1.482l-.388-.23-3.95 1.036 1.055-3.85-.252-.402a10.59 10.59 0 0 1-1.624-5.698c0-5.862 4.77-10.632 10.635-10.632 2.84 0 5.51 1.107 7.516 3.116a10.56 10.56 0 0 1 3.112 7.52c-.002 5.864-4.772 10.622-10.687 10.622Zm5.832-7.963c-.32-.16-1.892-.934-2.185-1.04-.293-.107-.506-.16-.72.16-.213.32-.826 1.04-1.013 1.253-.186.214-.373.24-.693.08-.32-.16-1.35-.498-2.572-1.588-.95-.847-1.592-1.894-1.778-2.214-.187-.32-.02-.493.14-.652.144-.143.32-.373.48-.56.16-.187.213-.32.32-.533.106-.213.053-.4-.027-.56-.08-.16-.72-1.733-.986-2.373-.26-.623-.524-.54-.72-.55l-.613-.01c-.213 0-.56.08-.853.4-.293.32-1.12 1.093-1.12 2.667 0 1.573 1.147 3.093 1.307 3.307.16.213 2.256 3.445 5.466 4.83.763.33 1.36.526 1.824.674.766.244 1.464.21 2.015.127.615-.092 1.892-.773 2.159-1.52.266-.747.266-1.387.186-1.52-.08-.133-.293-.213-.613-.373Z" />
    </svg>
  );
}

interface AuthWhatsAppSupportCardProps {
  compact?: boolean;
  className?: string;
}

export function AuthWhatsAppSupportCard({
  compact = false,
  className = '',
}: AuthWhatsAppSupportCardProps) {
  return (
    <div
      data-testid="whatsapp-support-card"
      className={`rounded-2xl bg-[#ECFDF3] dark:bg-emerald-950/35 border border-emerald-200/90 dark:border-emerald-800/70 shadow-xs ${
        compact ? 'p-3.5 sm:p-4' : 'p-4 sm:p-5'
      } ${className}`}
    >
      <div
        className={`flex flex-col ${
          compact ? 'gap-3' : 'sm:flex-row sm:items-center sm:justify-between gap-3.5'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0 text-left">
          <div
            className={`${
              compact ? 'w-9 h-9 rounded-xl' : 'w-11 h-11 rounded-2xl'
            } bg-[#25D366] text-white flex items-center justify-center shrink-0 shadow-sm shadow-emerald-600/20`}
          >
            <WhatsAppIcon className={compact ? 'w-5 h-5' : 'w-6 h-6'} />
          </div>
          <div className="min-w-0 space-y-0.5">
            <h3
              lang="bn"
              className={`font-bn font-bold text-[#0F172A] dark:text-white leading-snug ${
                compact ? 'text-xs sm:text-sm' : 'text-sm sm:text-[15px]'
              }`}
            >
              কোনো সমস্যা হলে?
            </h3>
            <p
              lang="bn"
              className={`font-bn text-slate-700 dark:text-emerald-100/90 leading-[1.6] ${
                compact ? 'text-[11px] sm:text-xs' : 'text-xs sm:text-[13px]'
              }`}
            >
              আমাদের {EDUTRACK_WHATSAPP_SUPPORT_NAME} WhatsApp Support-এর সাথে যোগাযোগ করুন।
            </p>
          </div>
        </div>

        <a
          href={EDUTRACK_WHATSAPP_SUPPORT_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Chat on WhatsApp with ${EDUTRACK_WHATSAPP_SUPPORT_NAME}`}
          data-testid="whatsapp-support-cta"
          className={`inline-flex items-center justify-center gap-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] active:scale-[0.99] text-white font-bold transition-all shadow-sm shadow-emerald-600/25 shrink-0 cursor-pointer ${
            compact
              ? 'w-full min-h-[40px] px-3.5 py-2 text-xs'
              : 'w-full sm:w-auto min-h-[44px] px-4 py-2.5 text-xs sm:text-[13px]'
          }`}
        >
          <WhatsAppIcon className="w-4 h-4 shrink-0" />
          <span>Chat on WhatsApp</span>
        </a>
      </div>
    </div>
  );
}

export function AuthTrustFooter({ className = '' }: { className?: string }) {
  return (
    <div
      data-testid="auth-trust-footer"
      className={`pt-4 border-t border-slate-200/80 dark:border-slate-800/80 flex items-center justify-center gap-2 text-center ${className}`}
    >
      <ShieldCheck
        className="w-4 h-4 text-[#0D5BFF] dark:text-blue-400 shrink-0"
        aria-hidden="true"
      />
      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 tracking-wide">
        Your data is safe with us
      </span>
    </div>
  );
}
