import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import supabase from '../lib/supabaseClient';
import { getOptionalUser } from '../lib/safeUser';
import OtpInput from '../components/OtpInput';

export default function Onboarding() {
  const router = useRouter();

  // session/user/profile state
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [hasProfile, setHasProfile] = useState(false);
  const [loading, setLoading] = useState(false);

  // which view to show
  const [sessionChecked, setSessionChecked] = useState(false);
  const [hasSession, setHasSession] = useState<boolean>(false);

  // sign-up form state (when not signed in)
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupNotice, setSignupNotice] = useState<string | null>(null);
  const [signupError, setSignupError] = useState<string | null>(null);
  const [signupLoading, setSignupLoading] = useState(false);

  // OTP verification state
  const [showOtpInput, setShowOtpInput] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState('');
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [resendingOtp, setResendingOtp] = useState(false);

  useEffect(() => {
    let mounted = true;

    (async () => {
      // First: check if a session exists
      const { data: { session } } = await supabase.auth.getSession();
      if (!mounted) return;

      setHasSession(!!session);

      if (!session) {
        // No session → show the Sign-Up UI (stay on this page; no redirect)
        setSessionChecked(true);
        return;
      }

      // We have a session → fetch user + profile information
      const { user } = await getOptionalUser();
      if (!mounted) return;

      if (!user) {
        console.error('getUser failed - invalid session, clearing...');
        await supabase.auth.signOut();
        setHasSession(false);
        setSessionChecked(true);
        return;
      }

      if (user?.email) setEmail(user.email);

      const metaName =
        (user?.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) || '';

      // Try profiles table for full_name
      const { data: profile, error: profileErr } = await supabase
        .from('profiles')
        .select('full_name')
        .eq('id', user!.id)
        .maybeSingle();

      if (profileErr) {
        console.warn('profiles fetch warning:', profileErr.message);
      }

      const name = profile?.full_name || metaName || '';
      setFullName(name);
      const hasExistingProfile = !!name;
      setHasProfile(hasExistingProfile);

      // Auto-redirect to dashboard if user already has a profile
      if (hasExistingProfile) {
        console.log('[Onboarding] User already has profile, redirecting to dashboard');
        router.replace('/dashboard');
        return;
      }

      setSessionChecked(true);
    })();

    return () => { mounted = false; };
  }, []);

  const saveProfile = async () => {
    if (!fullName.trim()) return alert('Please enter your name');

    setLoading(true);

    // Ensure session still exists
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      setLoading(false);
      alert('Your session has expired. Please log in again.');
      router.replace('/login');
      return;
    }

    const { data: { user }, error: getUserError } = await supabase.auth.getUser();
    if (getUserError || !user) {
      setLoading(false);
      console.error('getUser error on save:', getUserError?.message);
      alert('Could not find your session. Please log in again.');
      router.replace('/login');
      return;
    }

    // Update auth metadata
    const { error: updateErr } = await supabase.auth.updateUser({
      data: { full_name: fullName },
    });
    if (updateErr) {
      console.error('updateUser error:', updateErr.message);
    }

    // Upsert into profiles
    const { error: profileUpsertErr } = await supabase
      .from('profiles')
      .upsert({ id: user.id, full_name: fullName }, { onConflict: 'id' });

    if (profileUpsertErr) {
      console.warn('profiles upsert warning:', profileUpsertErr.message);
    }

    setLoading(false);
    router.replace('/dashboard');
  };

  const createAccount = async () => {
    if (!signupEmail || !signupPassword) {
      setSignupError('Please fill in email and password.');
      return;
    }

    try {
      setSignupError(null);
      setSignupNotice(null);
      setSignupLoading(true);

      console.log('[SIGNUP] Starting signup for:', signupEmail);

      const { error } = await supabase.auth.signUp({
        email: signupEmail,
        password: signupPassword,
      });

      setSignupLoading(false);

      if (error) {
        console.error('[SIGNUP] Signup error:', error);
        setSignupError(error.message);
        return;
      }

      console.log('[SIGNUP] Signup successful - showing OTP input');

      // Check if email confirmation is enabled
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        // Immediate session -> email confirmation disabled, proceed to profile
        console.log('[SIGNUP] Immediate session granted (email confirmation disabled)');
        setHasSession(true);
        setEmail(session.user.email ?? '');
        setSignupNotice(null);
      } else {
        // Email confirmation enabled -> show OTP input
        console.log('[SIGNUP] Email confirmation required - showing OTP input');
        setShowOtpInput(true);
        setSignupNotice('Check your email for a 6-digit verification code. Code expires in 5 minutes.');
      }
    } catch (err: any) {
      console.error('[SIGNUP] Exception during signup:', err);
      setSignupLoading(false);
      setSignupError(err?.message || 'An unexpected error occurred. Please try again.');
    }
  };

  const verifyOtp = async (code?: string) => {
    // Use parameter if provided (from onComplete), otherwise use state (from button click)
    const codeToVerify = code || otpCode;

    if (!codeToVerify || codeToVerify.length !== 6) {
      setOtpError('Please enter a valid 6-digit code');
      return;
    }

    try {
      setVerifyingOtp(true);
      setOtpError('');

      console.log('[OTP] Verifying code for:', signupEmail);

      const { error } = await supabase.auth.verifyOtp({
        email: signupEmail,
        token: codeToVerify,
        type: 'signup',
      });

      setVerifyingOtp(false);

      if (error) {
        console.error('[OTP] Verification error:', error);
        setOtpError(error.message || 'Invalid or expired code');
        return;
      }

      console.log('[OTP] [SUCCESS] Email verified successfully');

      // Email confirmed! Proceed to profile setup
      setHasSession(true);
      setEmail(signupEmail);
      setShowOtpInput(false);
    } catch (err: any) {
      console.error('[OTP] Exception during verification:', err);
      setVerifyingOtp(false);
      setOtpError(err?.message || 'An unexpected error occurred. Please try again.');
    }
  };

  const resendOtp = async () => {
    setResendingOtp(true);
    setOtpError('');

    console.log('[OTP] Resending code to:', signupEmail);

    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: signupEmail,
    });

    setResendingOtp(false);

    if (error) {
      console.error('[OTP] Resend error:', error);
      setOtpError(error.message || 'Failed to resend code');
    } else {
      console.log('[OTP] [SUCCESS] Code resent successfully');
      setSignupNotice('New verification code sent! Check your email.');
      setOtpCode(''); // Clear the input for new code
    }
  };

  const keypressSave = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') saveProfile();
  };
  const keypressSignup = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') createAccount();
  };

  if (!sessionChecked) {
    return (
      <div className="min-h-screen bg-sage-bg flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <div className="bg-white rounded-2xl shadow-xl p-8 border border-sage-200">
            <p className="text-sage-600">Loading…</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-sage-bg flex items-center justify-center p-6">
      <div className="w-full max-w-md">
        {/* Logo and Title */}
        <div className="text-center mb-8">
          <div className="inline-block bg-gradient-to-br from-sage-500 to-sage-600 p-4 rounded-2xl shadow-lg mb-4">
            <svg
              className="w-12 h-12 text-white/90"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 2c-5 4-6.5 9-4.9 13.2 1.1 2.9 3.2 5 4.9 6.8 1.7-1.8 3.8-3.9 4.9-6.8C18.5 11 17 6 12 2z" />
              <path d="M12 4v13" />
              <path d="M12 7c-2 .7-3.5 2-4.7 3.8" />
              <path d="M12 10c-1.7.6 3 1.7-3.9 3" />
              <path d="M12 13c-1 .5 1.8 1.2-2.5 2.2" />
              <path d="M12 7c2 .7 3.5 2 4.7 3.8" />
              <path d="M12 10c1.7.6 3 1.7 3.9 3" />
              <path d="M12 13c1 .5 1.8 1.2 2.5 2.2" />
              <path d="M12 20v2.5" />
            </svg>
          </div>
          <h1 className="text-3xl font-bold text-sage-800 mb-2">
            {hasSession ? (hasProfile ? 'Welcome Back!' : 'Welcome to SAGE!') : 'Create your account'}
          </h1>
          <p className="text-sage-600">
            {hasSession
              ? (hasProfile ? 'Update your profile' : 'Let&apos;s get you set up')
              : 'Safe product ingredient analysis'}
          </p>
        </div>

        {/* Card */}
        <div className="bg-white rounded-2xl shadow-xl p-8 border border-sage-200">
          {/* SIGN-UP UI (no session) */}
          {!hasSession && !showOtpInput && (
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-sage-700 mb-2">Email Address</label>
                <input
                  type="email"
                  className="w-full border border-sage-300 rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-sage-500 focus:border-transparent"
                  placeholder="you@example.com"
                  value={signupEmail}
                  onChange={(e) => setSignupEmail(e.target.value)}
                  onKeyPress={keypressSignup}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-sage-700 mb-2">Password</label>
                <input
                  type="password"
                  className="w-full border border-sage-300 rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-sage-500 focus:border-transparent"
                  placeholder="Create a password"
                  value={signupPassword}
                  onChange={(e) => setSignupPassword(e.target.value)}
                  onKeyPress={keypressSignup}
                />
              </div>
              <button
                disabled={signupLoading}
                className="w-full bg-sage-500 text-white py-3 rounded-lg font-semibold hover:bg-sage-600 disabled:opacity-60 disabled:cursor-not-allowed transition-colors shadow-md mt-2"
                onClick={createAccount}
              >
                {signupLoading ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="w-5 h-5 border-3 border-white border-t-transparent rounded-full animate-spin"></span>
                    <span>Creating account…</span>
                  </span>
                ) : (
                  'Create Account'
                )}
              </button>
              {signupNotice && <p className="text-sage-600 mt-3">{signupNotice}</p>}
              {signupError && <p className="text-red-600 mt-3">{signupError}</p>}
              <div className="mt-4 text-center">
                <button
                  className="text-sage-600 font-semibold hover:text-sage-800 underline"
                  onClick={() => router.push('/login')}
                >
                  Already have an account? Log in
                </button>
              </div>
            </div>
          )}

          {/* OTP VERIFICATION UI (after signup, before session) */}
          {!hasSession && showOtpInput && (
            <div className="space-y-6">
              <div className="text-center">
                <div className="w-16 h-16 bg-sage-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg className="w-8 h-8 text-sage-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                </div>
                <h2 className="text-xl font-bold text-sage-800 mb-2">Verify Your Email</h2>
                <p className="text-sm text-sage-600 mb-1">We sent a 6-digit code to:</p>
                <p className="text-sm font-semibold text-sage-800 mb-4">{signupEmail}</p>
              </div>

              {signupNotice && (
                <div className="bg-sage-50 border border-sage-200 rounded-lg p-3 text-sm text-sage-700 text-center">
                  {signupNotice}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-sage-700 mb-3 text-center">
                  Enter Verification Code
                </label>
                <OtpInput
                  value={otpCode}
                  onChange={setOtpCode}
                  onComplete={verifyOtp}
                  error={otpError}
                />
              </div>

              <button
                disabled={verifyingOtp || otpCode.length !== 6}
                className="w-full bg-sage-500 text-white py-3 rounded-lg font-semibold hover:bg-sage-600 disabled:opacity-60 disabled:cursor-not-allowed transition-colors shadow-md"
                onClick={() => verifyOtp()}
              >
                {verifyingOtp ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="w-5 h-5 border-3 border-white border-t-transparent rounded-full animate-spin"></span>
                    <span>Verifying...</span>
                  </span>
                ) : (
                  'Verify Email'
                )}
              </button>

              <div className="text-center space-y-2">
                <p className="text-sm text-sage-600">Didn&apos;t receive the code?</p>
                <button
                  disabled={resendingOtp}
                  className="text-sm text-sage-600 font-semibold hover:text-sage-800 underline disabled:opacity-60"
                  onClick={resendOtp}
                >
                  {resendingOtp ? 'Sending...' : 'Resend Code'}
                </button>
              </div>

              <div className="pt-4 border-t border-sage-200 text-center">
                <button
                  className="text-sm text-sage-600 hover:text-sage-800"
                  onClick={() => {
                    setShowOtpInput(false);
                    setOtpCode('');
                    setOtpError('');
                    setSignupNotice(null);
                  }}
                >
                  ← Back to signup
                </button>
              </div>
            </div>
          )}

          {/* PROFILE UI (has session) */}
          {hasSession && (
            <>
              <div className="mb-6">
                <div className="flex items-center gap-2 mb-4">
                  <div className="w-10 h-10 bg-sage-100 rounded-full flex items-center justify-center">
                    <svg className="w-6 h-6 text-sage-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-sage-800">Your Profile</h2>
                    <p className="text-sm text-sage-600">{email}</p>
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-sage-700 mb-2">Full Name</label>
                  <input
                    className="w-full border border-sage-300 rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-sage-500 focus:border-transparent"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    onKeyPress={keypressSave}
                    placeholder="Enter your full name"
                  />
                  <p className="text-xs text-sage-500 mt-1">This helps us personalize your experience</p>
                </div>

                <button
                  disabled={loading}
                  className="w-full bg-sage-500 text-white py-3 rounded-lg font-semibold hover:bg-sage-600 disabled:opacity-60 disabled:cursor-not-allowed transition-colors shadow-md mt-6"
                  onClick={saveProfile}
                >
                  {loading ? (
                    <span className="flex items-center justify-center gap-2">
                      <span className="w-5 h-5 border-3 border-white border-t-transparent rounded-full animate-spin"></span>
                      <span>Saving...</span>
                    </span>
                  ) : (
                    hasProfile ? 'Continue to Dashboard' : 'Save & Continue'
                  )}
                </button>
              </div>
            </>
          )}
        </div>

        <p className="text-center text-xs text-sage-500 mt-6">
          Already have your profile set up?{' '}
          <button onClick={() => router.push('/dashboard')} className="text-sage-600 font-semibold hover:text-sage-800 underline">
            Go to Dashboard
          </button>
        </p>
      </div>
    </div>
  );
}
