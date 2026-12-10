import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import ModalPortal from '../ModalPortal';
import type { User } from '../../store';
import { getTutorVerificationStatus } from '../../../shared/profileCompletion';

interface AdminManualVerificationModalProps {
  tutor: User | null;
  mode: 'manual_approve' | 'revoke';
  isSubmitting?: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void> | void;
}

export default function AdminManualVerificationModal({
  tutor,
  mode,
  isSubmitting = false,
  onClose,
  onConfirm,
}: AdminManualVerificationModalProps) {
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setReason('');
    setConfirmed(false);
    setError('');
  }, [tutor?.id, mode]);

  if (!tutor) return null;

  const verif = getTutorVerificationStatus(tutor);
  const isManualApprove = mode === 'manual_approve';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedReason = reason.trim();
    if (isManualApprove && !confirmed) {
      setError('Please confirm that you have independently verified this tutor before approving.');
      return;
    }
    if (isManualApprove && trimmedReason.length < 4) {
      setError('Please enter a short private verification reason (for internal Admin audit records only).');
      return;
    }
    setError('');
    await onConfirm(trimmedReason);
  };

  return (
    <ModalPortal
      isOpen={Boolean(tutor)}
      onClose={() => !isSubmitting && onClose()}
      level="elevated"
      labelledBy="admin-manual-verify-modal-title"
      overlayClassName="bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-[min(520px,calc(100vw-24px))] rounded-3xl bg-white dark:bg-[#111A2E] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto"
      >
        {/* Header */}
        <div
          className={`px-6 py-5 flex items-start justify-between gap-4 border-b ${
            isManualApprove
              ? 'bg-gradient-to-r from-[#0B132B] via-[#132248] to-[#1A3168] text-white border-white/10'
              : 'bg-rose-50 dark:bg-rose-950/35 text-rose-950 dark:text-rose-100 border-rose-200/80 dark:border-rose-900/40'
          }`}
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${
                isManualApprove
                  ? 'bg-emerald-500/20 border-emerald-400/35 text-emerald-300'
                  : 'bg-rose-100 dark:bg-rose-900/50 border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-300'
              }`}
            >
              {isManualApprove ? <UserCheck className="w-5 h-5" /> : <ShieldAlert className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h3
                id="admin-manual-verify-modal-title"
                className="text-base sm:text-lg font-black tracking-tight leading-snug"
              >
                {isManualApprove ? 'Manually Verify Tutor' : 'Revoke Tutor Verification'}
              </h3>
              <p
                className={`text-xs mt-0.5 truncate ${
                  isManualApprove ? 'text-slate-300' : 'text-rose-700 dark:text-rose-300'
                }`}
              >
                {tutor.name || 'Tutor'} • {tutor.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close modal"
            className={`min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              isManualApprove
                ? 'bg-white/10 hover:bg-white/20 text-white'
                : 'bg-rose-100/80 hover:bg-rose-200 dark:bg-rose-900/40 text-rose-700 dark:text-rose-200'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {isManualApprove ? (
            <>
              <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs leading-relaxed text-amber-950 dark:text-amber-100">
                  <p className="font-bold">
                    {verif.hasSubmittedAnyDocument
                      ? 'Manual Admin Verification Exception'
                      : 'No NID or College/University ID Document Uploaded'}
                  </p>
                  <p className="text-amber-900/85 dark:text-amber-200/85">
                    {verif.hasSubmittedAnyDocument
                      ? 'You are approving this tutor via Manual Admin Verification. They will receive full Verified Tutor privileges.'
                      : 'This tutor has not uploaded an NID or College/University ID card. Approving manually grants full Verified Tutor privileges and displays "Identity Verified by Admin" without falsely claiming any document was uploaded.'}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="admin-manual-verify-reason"
                    className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200"
                  >
                    Private Verification Reason <span className="text-rose-500">*</span>
                  </label>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <Lock className="w-3 h-3 text-[#0D5BFF]" />
                    Admin-only audit log
                  </span>
                </div>
                <textarea
                  id="admin-manual-verify-reason"
                  rows={3}
                  maxLength={1000}
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="e.g. Personally known BUET instructor; verified university credentials via phone/WhatsApp."
                  className="w-full rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-4 py-3 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D5BFF] resize-none"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Stored exclusively in protected Admin verification audit records — never visible to students, guardians, or public visitors.
                </p>
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => {
                    setConfirmed(e.target.checked);
                    if (error) setError('');
                  }}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#0D5BFF] focus:ring-[#0D5BFF] accent-[#0D5BFF]"
                />
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 leading-relaxed">
                  I confirm that I have independently verified <strong>{tutor.name || 'this tutor'}</strong> and authorize Manual Admin Verification without requiring an uploaded identity document.
                </span>
              </label>
            </>
          ) : (
            <>
              <div className="p-4 rounded-2xl bg-rose-50/80 dark:bg-rose-950/25 border border-rose-200 dark:border-rose-900/50 flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs leading-relaxed text-rose-950 dark:text-rose-100">
                  <p className="font-bold">Immediate Privilege Revocation</p>
                  <p className="text-rose-900/85 dark:text-rose-200/85">
                    Revoking verification immediately removes the Verified badge, hides the tutor from public search and homepage listings, and restores identity verification restrictions in real time.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="admin-revoke-reason"
                  className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 block"
                >
                  Private Revocation Note (Optional)
                </label>
                <textarea
                  id="admin-revoke-reason"
                  rows={3}
                  maxLength={1000}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Verification revoked pending updated institutional ID review."
                  className="w-full rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-4 py-3 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500 resize-none"
                />
              </div>
            </>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`min-h-[44px] px-5 py-2.5 rounded-xl text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-50 ${
                isManualApprove
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {isManualApprove ? (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>{isSubmitting ? 'Verifying...' : 'Confirm Manual Verification'}</span>
                </>
              ) : (
                <>
                  <ShieldAlert className="w-4 h-4" />
                  <span>{isSubmitting ? 'Revoking...' : 'Confirm Revoke Verification'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </ModalPortal>
  );
}
