import React, { useState } from 'react';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from 'firebase/auth';
import { Lock, Eye, EyeOff, AlertCircle, CheckCircle2, KeyRound, ShieldCheck } from 'lucide-react';
import { auth } from '../lib/firebase';
import { evaluatePasswordStrength } from '../../shared/passwordPolicy';
import { formatUserFriendlyError, parseApiResponse } from '../lib/errorMonitoring';
import PasswordStrengthMeter from './PasswordStrengthMeter';

interface ChangePasswordCardProps {
  userEmail?: string;
  userName?: string;
  userPhone?: string;
}

export default function ChangePasswordCard({
  userEmail,
  userName,
  userPhone,
}: ChangePasswordCardProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const fbUser = auth.currentUser;
  const providerIds = (fbUser?.providerData || []).map((p) => p.providerId);
  const hasPasswordProvider = providerIds.includes('password');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSuccess('');

    if (!fbUser || !fbUser.email) {
      setError('Please sign in again to change your password.');
      return;
    }

    if (!currentPassword) {
      setError('Please enter your current password.');
      return;
    }

    // Never trim passwords
    const pwEval = evaluatePasswordStrength(newPassword, {
      email: userEmail || fbUser.email,
      name: userName,
      phone: userPhone,
    });
    if (!pwEval.valid) {
      setError(pwEval.error || 'Please choose a stronger password (at least 15 characters).');
      return;
    }

    if (newPassword === currentPassword) {
      setError('Your new password must be different from your current password.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      // Enforce backend validation before mutating Firebase Auth credential
      const checkRes = await fetch('/api/auth/validate-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: newPassword,
          email: userEmail || fbUser.email,
          name: userName,
          phone: userPhone,
        }),
      });
      const { data: checkData } = await parseApiResponse(checkRes);
      if (!checkRes.ok || checkData?.valid === false) {
        setError(checkData?.error || 'Password does not meet security requirements.');
        setSubmitting(false);
        return;
      }

      const credential = EmailAuthProvider.credential(fbUser.email, currentPassword);
      await reauthenticateWithCredential(fbUser, credential);
      await updatePassword(fbUser, newPassword);

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess('Your password has been updated securely.');
    } catch (err: any) {
      const code = String(err?.code || '').toLowerCase();
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        setError('Your current password is incorrect. Please check and try again.');
      } else {
        setError(formatUserFriendlyError(err, 'reset'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      id="account-security-change-password"
      className="bg-white dark:bg-[#111A2E] rounded-2xl sm:rounded-3xl p-5 sm:p-7 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5"
    >
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-800/60 text-[#0D5BFF] flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-black text-[#0B132B] dark:text-white uppercase tracking-tight">
              Account Password &amp; Security
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Use at least 15 characters or a secure multi-word passphrase. Common and predictable passwords are automatically blocked.
            </p>
          </div>
        </div>
      </div>

      {!hasPasswordProvider ? (
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex items-start gap-3 text-xs text-slate-700 dark:text-slate-300">
          <ShieldCheck className="w-5 h-5 text-[#0D5BFF] shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-[#0B132B] dark:text-white">Signed in via Google</p>
            <p className="mt-1 leading-relaxed">
              Your account uses Google Sign-In for authentication. Your password and security settings are managed directly through your Google Account.
            </p>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs font-semibold flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-200 text-xs font-semibold flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{success}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Current Password */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                Current Password *
              </label>
              <div className="relative">
                <input
                  type={showCurrent ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value);
                    setError('');
                    setSuccess('');
                  }}
                  placeholder="Enter current password"
                  className="w-full min-h-[44px] pl-10 pr-11 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-medium text-[#0B132B] dark:text-white focus:outline-none focus:border-[#0D5BFF]"
                />
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <button
                  type="button"
                  onClick={() => setShowCurrent((v) => !v)}
                  aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center rounded-full text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                >
                  {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* New Password */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                New Password (Min 15 chars) *
              </label>
              <div className="relative">
                <input
                  type={showNew ? 'text' : 'password'}
                  autoComplete="new-password"
                  maxLength={128}
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    setError('');
                    setSuccess('');
                  }}
                  placeholder="Min 15 chars or strong passphrase"
                  className="w-full min-h-[44px] pl-10 pr-11 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-medium text-[#0B132B] dark:text-white focus:outline-none focus:border-[#0D5BFF]"
                />
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  aria-label={showNew ? 'Hide new password' : 'Show new password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center rounded-full text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm New Password */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                Confirm New Password *
              </label>
              <div className="relative">
                <input
                  type={showConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  maxLength={128}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setError('');
                    setSuccess('');
                  }}
                  placeholder="Re-enter new password"
                  className="w-full min-h-[44px] pl-10 pr-11 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-medium text-[#0B132B] dark:text-white focus:outline-none focus:border-[#0D5BFF]"
                />
                <ShieldCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center rounded-full text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          <PasswordStrengthMeter
            password={newPassword}
            userContext={{
              email: userEmail || fbUser?.email || undefined,
              name: userName,
              phone: userPhone,
            }}
          />

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] px-6 py-2.5 bg-[#0D5BFF] hover:bg-blue-700 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-md transition-all disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Updating Password...' : 'Update Password'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
