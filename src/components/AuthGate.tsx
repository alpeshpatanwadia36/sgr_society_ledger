import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { signInWithPopup, signOut } from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CalendarRange,
  ExternalLink,
  IndianRupee,
  LogOut,
  MapPin,
  ShieldAlert,
} from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { PWAInstallButton } from './PWAInstallButton';

export const SOCIETY_INFO = {
  name: 'Shyam Gopika Residency',
  address: 'Near Parivar Char Rasta, Waghodia–Dabhoi Ring Road, Bapod, Vadodara, Gujarat – 390019',
  city: 'Vadodara, Gujarat',
  mapUrl: 'https://share.google/1KH8CiDiyKTJMhANk',
  financialYear: '1 Apr – 31 Mar',
  annualMaintenance: '₹7,800 / year',
} as const;

interface AuthGateProps {
  user: User | null;
  accessDenied: boolean;
}

export const AuthGate: React.FC<AuthGateProps> = ({ user, accessDenied }) => {
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      if (code === 'auth/popup-closed-by-user' || msg.includes('popup-closed-by-user')) {
        return;
      }
      if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        const host = window.location.hostname || 'this domain';
        setAuthError(
          `"${host}" is not authorized in Firebase Auth. Add it under Firebase Console → Authentication → Settings → Authorized domains.`
        );
      } else {
        setAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSwitchAccount = async () => {
    await signOut(auth);
  };

  // Unauthorized Google account — strictly blocked (no self-registration)
  if (user && accessDenied) {
    return (
      <div className="h-dvh bg-slate-50 flex items-center justify-center p-4 overflow-hidden">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-red-50 text-red-700 shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-red-700">{SOCIETY_INFO.name}</p>
              <h1 className="mt-0.5 text-lg font-semibold text-slate-900">
                Email not authorized
              </h1>
            </div>
          </div>

          <p className="mt-3 text-sm text-slate-600 leading-relaxed">
            <span className="font-mono font-medium text-slate-900">{user.email}</span> is not on
            the authorized member list for {SOCIETY_INFO.name}.
          </p>

          <p className="mt-2 text-xs text-slate-500 leading-relaxed">
            Contact the Society Admin to add your Gmail address, then sign in again.
          </p>

          <div className="mt-5 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={handleSwitchAccount}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign Out &amp; Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-dvh overflow-hidden bg-slate-50 flex flex-col">
      {/* Minimal Header (no Sign In button) */}
      <header className="w-full border-b border-slate-200 bg-white shrink-0">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-center sm:justify-start gap-2">
          <Building2 className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-700 shrink-0" />
          <span className="text-sm sm:text-base font-bold tracking-tight text-slate-900 truncate">
            {SOCIETY_INFO.name}
          </span>
        </div>
      </header>

      {/* Single-Viewport Centered Card — Zero Vertical Scroll on Mobile & Desktop */}
      <main className="flex-1 flex items-center justify-center px-4 py-4 sm:px-6">
        <div className="w-full max-w-md md:max-w-3xl bg-white border border-slate-200 rounded-xl md:grid md:grid-cols-12 md:divide-x md:divide-slate-200">
          {/* Society Basic Details */}
          <section className="p-5 sm:p-7 md:col-span-7">
            <p className="text-[11px] font-medium text-emerald-700">
              Society Accounts &amp; Maintenance Portal
            </p>
            <h1 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-slate-900 leading-snug">
              {SOCIETY_INFO.name}
            </h1>

            <dl className="mt-3.5 pt-3.5 border-t border-slate-200 space-y-3 text-xs sm:text-sm">
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <dt className="text-[11px] font-medium text-slate-500">Address</dt>
                  <dd className="mt-0.5 text-slate-800 leading-snug">
                    {SOCIETY_INFO.address}
                  </dd>
                  <a
                    href={SOCIETY_INFO.mapUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:underline"
                  >
                    Open in Google Maps
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100">
                <div className="flex items-start gap-2">
                  <CalendarRange className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <dt className="text-[11px] font-medium text-slate-500">Financial Year</dt>
                    <dd className="mt-0.5 text-xs sm:text-sm text-slate-800 font-mono">
                      {SOCIETY_INFO.financialYear}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-2">
                  <IndianRupee className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <dt className="text-[11px] font-medium text-slate-500">Annual Fee</dt>
                    <dd className="mt-0.5 text-xs sm:text-sm text-slate-800 font-mono tabular-nums">
                      {SOCIETY_INFO.annualMaintenance}
                    </dd>
                  </div>
                </div>
              </div>
            </dl>
          </section>

          {/* Direct Member Sign In */}
          <section className="px-5 pb-5 pt-4 sm:p-7 md:col-span-5 border-t border-slate-200 md:border-t-0 flex flex-col justify-center">
            <h2 className="text-base sm:text-lg font-semibold text-slate-900">Member Sign In</h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 leading-snug">
              Use your society-registered Gmail to access society expenses, income, and reports.
            </p>

            {authError && (
              <div className="mt-3 p-2.5 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={signingIn}
              className="mt-4 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              <span>{signingIn ? 'Opening Google Sign-In...' : 'Sign in with Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="mt-2.5">
              <PWAInstallButton variant="full" />
            </div>

            <p className="mt-2.5 text-[11px] text-center md:text-left text-slate-500">
              Authorized society Gmail accounts only.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
};
