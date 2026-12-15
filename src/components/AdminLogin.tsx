import React, { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { ArrowLeft, Building2, KeyRound, Lock, Mail, Phone, ShieldCheck, User, UserCheck, UserPlus } from 'lucide-react';
import { auth, FIREBASE_PROJECT_ID, googleAuthProvider } from '../lib/firebase';
import { checkBootstrapInitialized, ensureClientProfile, ensureStaffProfile } from '../services/erpService';
import { NexoraEmblem } from './PublicHeaderFooter';

interface AdminLoginProps {
  onNavigate: (path: string) => void;
  onAuthenticated: (targetPath?: string) => void;
  initialMode?: 'login' | 'signup';
  isAdminAuth?: boolean;
  authNotice?: string | null;
}

export const AdminLogin: React.FC<AdminLoginProps> = ({
  onNavigate,
  onAuthenticated,
  initialMode = 'login',
  isAdminAuth = false,
  authNotice,
}) => {
  const [mode, setMode] = useState<'login' | 'signup' | 'setup' | 'reset'>(initialMode);
  const [bootstrapExists, setBootstrapExists] = useState<boolean>(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
    setError(null);
    setInfo(null);
  }, [initialMode]);

  useEffect(() => {
    void checkBootstrapInitialized().then((exists) => {
      setBootstrapExists(exists);
    });
  }, []);

  const routeSignedInUser = async (
    uid: string,
    userEmail: string,
    userName: string,
    extra?: { phone?: string; company?: string },
  ) => {
    const staff = await ensureStaffProfile(
      uid,
      userEmail,
      userName || 'Member',
      !bootstrapExists && isAdminAuth,
    );
    if (staff && staff.active) {
      onAuthenticated(isAdminAuth ? '/admin' : '/portal');
      return;
    }
    await ensureClientProfile({
      uid,
      email: userEmail,
      displayName: userName || userEmail.split('@')[0] || 'Client',
      phone: extra?.phone,
      company: extra?.company,
    });
    onAuthenticated('/portal');
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      await routeSignedInUser(
        cred.user.uid,
        cred.user.email || '',
        cred.user.displayName || 'Member',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (msg.includes('auth/unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setError(
          `Domain "${host}" is not authorized in Firebase Authentication yet. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains, or create an account with email & password below.`,
        );
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }

    if (mode === 'reset') {
      setLoading(true);
      try {
        await sendPasswordResetEmail(auth, email.trim());
        setInfo('Password reset link sent to your email address.');
        setMode('login');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not send reset email.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signup') {
        if (!displayName.trim()) {
          setError('Please enter your full name.');
          setLoading(false);
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: displayName.trim() });
        try {
          sessionStorage.setItem(
            `nexora_pending_client_${cred.user.uid}`,
            JSON.stringify({
              displayName: displayName.trim(),
              phone: phone.trim(),
              company: company.trim(),
            }),
          );
        } catch {
          // Ignore sessionStorage restriction
        }
        await sendEmailVerification(cred.user);
        setInfo(
          'Account created! Please check your inbox and click the verification link to sign in—or continue immediately with Google Sign-In below.',
        );
        setMode('login');
      } else if (mode === 'setup') {
        if (!displayName.trim()) {
          setError('Please enter the administrator display name.');
          setLoading(false);
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: displayName.trim() });
        await sendEmailVerification(cred.user);
        setInfo(
          'First administrator account created. A verification email has been sent—verify your email to unlock full database access, or use Google Sign-In for instant verified access.',
        );
        setMode('login');
      } else {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        if (!cred.user.emailVerified) {
          await sendEmailVerification(cred.user).catch(() => undefined);
          setInfo(
            'Your email is not yet verified. Please click the verification link in your inbox (or sign in with Google for instant verified access).',
          );
        } else {
          await routeSignedInUser(
            cred.user.uid,
            cred.user.email || '',
            cred.user.displayName || 'Member',
          );
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('operation-not-allowed')) {
        setError(
          `Email/Password sign-in is not enabled yet in Firebase Console (${FIREBASE_PROJECT_ID} → Authentication → Sign-in method). Enable Email/Password there, or use "Continue with Google" below immediately.`,
        );
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#16040C] via-[#3A0A22] to-[#120822] text-white flex flex-col justify-between p-4 sm:p-8">
      <div className="mx-auto w-full max-w-md flex items-center justify-between">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-200 hover:text-[#F2B94B] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Public Website
        </button>
        <div className="flex items-center gap-2">
          <NexoraEmblem className="w-5 h-5" />
          <span className="font-display text-sm font-bold text-[#F2B94B]">NEXORA</span>
        </div>
      </div>

      <main className="mx-auto w-full max-w-md my-8 rounded-2xl border border-white/15 bg-white text-slate-900 p-7 sm:p-8 shadow-2xl space-y-5">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#6A102E]">
            <ShieldCheck className="w-4 h-4" />
            <span>
              {isAdminAuth
                ? 'NEXORA Staff & Accounting ERP Console'
                : 'NEXORA Client & Partner Account Portal'}
            </span>
          </div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900">
            {mode === 'signup'
              ? 'Create Your Account'
              : mode === 'setup'
                ? 'First Administrator Setup'
                : mode === 'reset'
                  ? 'Reset Password'
                  : isAdminAuth
                    ? 'Administrator Sign In'
                    : 'Sign In to NEXORA'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {mode === 'signup'
              ? 'Register for instant access to your NEXORA Client Portal, 10% Christmas Offer quotes, and project briefings.'
              : 'Sign in to access your NEXORA Client Account, request proposals, or launch the authorized Staff ERP.'}
          </p>
        </div>

        {/* Sign In / Sign Up Switcher */}
        {mode !== 'reset' && mode !== 'setup' && (
          <div role="tablist" aria-label="Authentication mode" className="grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-100 p-1">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setError(null);
                setInfo(null);
                setMode('login');
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
                mode === 'login'
                  ? 'bg-[#6A102E] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => {
                setError(null);
                setInfo(null);
                setMode('signup');
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
                mode === 'signup'
                  ? 'bg-[#6A102E] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              Sign Up
            </button>
          </div>
        )}

        {(authNotice || error) && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 leading-relaxed">
            {error || authNotice}
          </div>
        )}

        {info && (
          <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800 leading-relaxed">
            {info}
          </div>
        )}

        {mode !== 'reset' && (
          <>
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2.5 rounded-lg bg-[#F2B94B] px-4 py-3 text-sm font-bold text-[#1A050D] hover:bg-[#F7CA6E] disabled:opacity-60 transition-colors cursor-pointer shadow-sm"
            >
              <UserCheck className="w-4 h-4" />
              {mode === 'signup' ? 'Sign Up with Google' : 'Continue with Google'}
            </button>

            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t border-slate-200" />
              <span className="mx-3 shrink text-xs text-slate-400">or use email</span>
              <div className="flex-grow border-t border-slate-200" />
            </div>
          </>
        )}

        <form onSubmit={handleEmailSubmit} className="space-y-3.5">
          {(mode === 'signup' || mode === 'setup') && (
            <div>
              <label htmlFor="auth-display-name" className="block text-xs font-semibold text-slate-700 mb-1">
                {mode === 'setup' ? 'Administrator Full Name *' : 'Full Name *'}
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  id="auth-display-name"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={mode === 'setup' ? 'David' : 'Tariq Mahmood'}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:border-[#6A102E] focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          )}

          {mode === 'signup' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="auth-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                  Phone / WhatsApp
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    id="auth-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0309 8712812"
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 pl-10 pr-3 py-2.5 text-sm text-slate-900 focus:border-[#6A102E] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="auth-company" className="block text-xs font-semibold text-slate-700 mb-1">
                  Company (Optional)
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    id="auth-company"
                    type="text"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="Apex Enterprises"
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 pl-10 pr-3 py-2.5 text-sm text-slate-900 focus:border-[#6A102E] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700 mb-1">
              Email Address *
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:border-[#6A102E] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {mode !== 'reset' && (
            <div>
              <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700 mb-1">
                Password *
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:border-[#6A102E] focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#6A102E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#82153A] disabled:opacity-60 transition-colors cursor-pointer"
          >
            {mode === 'signup' ? (
              <UserPlus className="w-4 h-4 text-[#F2B94B]" />
            ) : (
              <KeyRound className="w-4 h-4 text-[#F2B94B]" />
            )}
            {loading
              ? 'Please wait...'
              : mode === 'signup'
                ? 'Create Account'
                : mode === 'setup'
                  ? 'Create First Administrator'
                  : mode === 'reset'
                    ? 'Send Password Reset Link'
                    : 'Sign In with Email'}
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 text-xs text-slate-500">
          {mode !== 'reset' ? (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setInfo(null);
                setMode('reset');
              }}
              className="hover:text-[#6A102E] font-medium cursor-pointer"
            >
              Forgot password?
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setMode('login')}
              className="hover:text-[#6A102E] font-medium cursor-pointer"
            >
              Back to Sign In
            </button>
          )}

          {!bootstrapExists && mode !== 'setup' && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setInfo(null);
                setMode('setup');
              }}
              className="text-[#6A102E] font-semibold hover:underline cursor-pointer"
            >
              First-Time Admin Setup
            </button>
          )}
          {mode === 'setup' && (
            <button
              type="button"
              onClick={() => setMode('login')}
              className="hover:text-[#6A102E] font-medium cursor-pointer"
            >
              Already have an account?
            </button>
          )}
        </div>
      </main>

      <footer className="text-center text-xs text-slate-300">
        NEXORA · Islamabad, Pakistan · Protected Session Management
      </footer>
    </div>
  );
};

