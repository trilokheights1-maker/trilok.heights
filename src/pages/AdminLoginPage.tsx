import React, { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BUSINESS_NAME, LOGO_URL, TELUGU_TAGLINE } from '../types';
import { loginAdminPasscode, setupAdminPasscode } from '../lib/api';

interface AdminLoginPageProps {
  needsSetup: boolean;
  onServerAuthSuccess: () => void;
}

export const AdminLoginPage: React.FC<AdminLoginPageProps> = ({
  needsSetup,
  onServerAuthSuccess,
}) => {
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!passcode.trim()) {
      setErrorMsg('Please enter the admin password.');
      return;
    }

    if (needsSetup) {
      if (passcode.trim().length < 6) {
        setErrorMsg('Choose an admin password of at least 6 characters.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setErrorMsg('Passwords do not match.');
        return;
      }
      setBusy(true);
      const res = await setupAdminPasscode(passcode.trim());
      setBusy(false);
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not save admin password.');
        return;
      }
      setPasscode('');
      setConfirmPasscode('');
      onServerAuthSuccess();
      return;
    }

    setBusy(true);
    const res = await loginAdminPasscode(passcode.trim());
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Incorrect admin password.');
      return;
    }
    setPasscode('');
    onServerAuthSuccess();
  };

  return (
    <div className="min-h-screen site-bg flex items-center justify-center p-5">
      <div className="w-full max-w-md rounded-2xl border border-[#C9A14A]/45 bg-[#0B1220] text-[#F8FAFC] p-8 sm:p-10 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <span className="w-24 h-24 rounded-full overflow-hidden ring-2 ring-[#D9B86A]/80 bg-[#0B1220] shadow-xl block">
            <img
              src={LOGO_URL}
              alt={BUSINESS_NAME}
              className="w-full h-full object-cover scale-[1.04]"
              referrerPolicy="no-referrer"
            />
          </span>
          <h1 className="mt-4 font-display text-3xl font-semibold tracking-wider">
            {BUSINESS_NAME}
          </h1>
          <p className="mt-1 text-xs text-[#E8D097] tracking-[0.16em]">
            {TELUGU_TAGLINE} · Admin Panel
          </p>
        </div>

        <form onSubmit={handlePasscodeSubmit} className="mt-8 space-y-4">
          <div className="flex items-center gap-2 text-xs font-medium text-[#CBD5E1]">
            <KeyRound className="w-4 h-4 text-[#D9B86A]" />
            <span>
              {needsSetup ? 'Set Admin Password (One-Time Setup)' : 'Enter Admin Password'}
            </span>
          </div>

          {needsSetup && (
            <p className="text-xs leading-relaxed text-[#94A3B8]">
              Create the admin password below. Anyone with this password can sign in from any
              device and stays logged in until manually clicking Logout.
            </p>
          )}

          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              autoFocus
              required
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoComplete={needsSetup ? 'new-password' : 'current-password'}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder={needsSetup ? 'Create admin password' : 'Admin password'}
              className="w-full rounded-lg border border-[#26344E] bg-[#090D16] pl-4 pr-11 py-3 text-sm text-white placeholder-[#64748B] focus:outline-none focus:border-[#D9B86A]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#D9B86A] transition-colors cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {needsSetup && (
            <input
              type={showPassword ? 'text' : 'password'}
              required
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="new-password"
              value={confirmPasscode}
              onChange={(e) => setConfirmPasscode(e.target.value)}
              placeholder="Confirm admin password"
              className="w-full rounded-lg border border-[#26344E] bg-[#090D16] px-4 py-3 text-sm text-white placeholder-[#64748B] focus:outline-none focus:border-[#D9B86A]"
            />
          )}

          {errorMsg && <p className="text-xs text-[#FCA5A5]">{errorMsg}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-[#D9B86A] hover:bg-[#E8D097] text-[#0B1220] py-3 text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-2"
          >
            <Lock className="w-4 h-4" />
            {busy ? 'Verifying...' : needsSetup ? 'Save Password & Enter' : 'Login to Admin Panel'}
          </button>

          <p className="text-[11px] text-center text-[#94A3B8]">
            You will stay logged in on this device until you manually click Logout.
          </p>
        </form>

        <div className="mt-8 pt-6 border-t border-[#1E2B45] text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8] hover:text-[#D9B86A] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return to website
          </Link>
        </div>
      </div>
    </div>
  );
};
