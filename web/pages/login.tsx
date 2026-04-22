import { useRouter } from 'next/router';
import Link from 'next/link';
import { useState } from 'react';
import  supabase  from '../lib/supabaseClient';
import OtpInput from '../components/OtpInput';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [resendMessage, setResendMessage] = useState('');

  // OTP verification state
  const [showOtpInput, setShowOtpInput] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState('');
  const [verifyingOtp, setVerifyingOtp] = useState(false);

  const router = useRouter();

  const signIn = async () => {
    if (!email || !password) return alert('Please fill in all fields');

    setLoading(true);
    const { error, data } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);

    if (error) return alert(error.message);

    // Check if user already has a profile
    if (data.user) {
      // [SUCCESS] Check if email is confirmed
      if (!data.user.email_confirmed_at) {
        console.log('[Login] Email not confirmed for user:', data.user.email);
        setNeedsConfirmation(true);
        // Sign out the user since they can't access the app yet
        await supabase.auth.signOut();
        return;
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('full_name')
        .eq('id', data.user.id)
        .maybeSingle();

      const metaName = data.user.user_metadata?.full_name || data.user.user_metadata?.name || '';
      const hasProfile = !!(profile?.full_name || metaName);

      // Redirect to dashboard if profile exists, otherwise to onboarding
      if (hasProfile) {
        router.replace('/dashboard');
      } else {
        router.replace('/onboarding');
      }
    } else {
      router.replace('/onboarding');
    }
  };

  const resendConfirmationEmail = async () => {
    if (!email) return alert('Please enter your email address');

    setResendingEmail(true);
    setResendMessage('');
    setOtpError('');

    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email,
    });

    setResendingEmail(false);

    if (error) {
      setResendMessage(`Failed to resend: ${error.message}`);
    } else {
      setResendMessage('Verification code sent! Check your inbox (and spam folder).');
      setShowOtpInput(true);
      setOtpCode(''); // Clear previous code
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

      console.log('[Login OTP] Verifying code for:', email);

      const { error } = await supabase.auth.verifyOtp({
        email: email,
        token: codeToVerify,
        type: 'signup',
      });

      setVerifyingOtp(false);

      if (error) {
        console.error('[Login OTP] Verification error:', error);
        setOtpError(error.message || 'Invalid or expired code');
        return;
      }

      console.log('[Login OTP] [SUCCESS] Email verified successfully');

      // Email confirmed! Now try to sign in again
      setNeedsConfirmation(false);
      setShowOtpInput(false);
      setOtpCode('');
      setResendMessage('Email verified! You can now log in.');

      // Auto-login after verification
      const { error: loginError } = await supabase.auth.signInWithPassword({ email, password });
      if (!loginError) {
        // Check profile and redirect
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('full_name')
            .eq('id', user.id)
            .maybeSingle();

          const metaName = user.user_metadata?.full_name || user.user_metadata?.name || '';
          const hasProfile = !!(profile?.full_name || metaName);

          router.replace(hasProfile ? '/dashboard' : '/onboarding');
        }
      }
    } catch (err: any) {
      console.error('[Login OTP] Exception during verification:', err);
      setVerifyingOtp(false);
      setOtpError(err?.message || 'An unexpected error occurred. Please try again.');
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') signIn();
  };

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
              <path d="M12 10c-1.7.6-3 1.7-3.9 3" />
              <path d="M12 13c-1 .5-1.8 1.2-2.5 2.2" />
              <path d="M12 7c2 .7 3.5 2 4.7 3.8" />
              <path d="M12 10c1.7.6 3 1.7 3.9 3" />
              <path d="M12 13c1 .5 1.8 1.2 2.5 2.2" />
              <path d="M12 20v2.5" />
            </svg>
          </div>
          <h1 className="text-3xl font-bold text-sage-800 mb-2">Welcome to SAGE</h1>
          <p className="text-sage-600">Safe product ingredient analysis</p>
        </div>

        {/* Login Card */}
        <div className="bg-white rounded-2xl shadow-xl p-8 border border-sage-200">
          <h2 className="text-2xl font-bold text-sage-800 mb-6">Log In</h2>

          <div className="space-y-4">
            {needsConfirmation && (
              <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 mb-4">
                <div className="flex items-start gap-3">
                  <svg className="w-5 h-5 text-yellow-600 mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                  </svg>
                  <div className="flex-1">
                    <h3 className="font-semibold text-yellow-800 mb-1">Email Confirmation Required</h3>
                    <p className="text-sm text-yellow-700 mb-3">
                      Please confirm your email address before logging in. {showOtpInput ? 'Enter the 6-digit code sent to your email.' : 'Click below to receive a verification code.'}
                    </p>

                    {!showOtpInput ? (
                      <>
                        <button
                          onClick={resendConfirmationEmail}
                          disabled={resendingEmail}
                          className="text-sm bg-yellow-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-yellow-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                        >
                          {resendingEmail ? 'Sending...' : 'Send Verification Code'}
                        </button>
                        {resendMessage && (
                          <p className={`text-sm mt-2 ${resendMessage.includes('Failed') ? 'text-red-600' : 'text-green-600'}`}>
                            {resendMessage}
                          </p>
                        )}
                      </>
                    ) : (
                      <div className="space-y-3">
                        <OtpInput
                          value={otpCode}
                          onChange={setOtpCode}
                          onComplete={verifyOtp}
                          error={otpError}
                        />
                        <button
                          disabled={verifyingOtp || otpCode.length !== 6}
                          className="w-full bg-yellow-600 text-white py-2 rounded-lg font-medium hover:bg-yellow-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors text-sm"
                          onClick={() => verifyOtp()}
                        >
                          {verifyingOtp ? 'Verifying...' : 'Verify Code'}
                        </button>
                        <div className="flex justify-between items-center text-xs">
                          <button
                            disabled={resendingEmail}
                            className="text-yellow-700 hover:text-yellow-800 underline disabled:opacity-60"
                            onClick={resendConfirmationEmail}
                          >
                            {resendingEmail ? 'Sending...' : 'Resend code'}
                          </button>
                          <button
                            className="text-yellow-700 hover:text-yellow-800"
                            onClick={() => {
                              setShowOtpInput(false);
                              setOtpCode('');
                              setOtpError('');
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                        {resendMessage && (
                          <p className={`text-xs ${resendMessage.includes('Failed') ? 'text-red-600' : 'text-green-600'}`}>
                            {resendMessage}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-sage-700 mb-2">
                Email Address
              </label>
              <input
                type="email"
                className="w-full border border-sage-300 rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-sage-500 focus:border-transparent"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onKeyPress={handleKeyPress}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-sage-700 mb-2">
                Password
              </label>
              <input
                type="password"
                className="w-full border border-sage-300 rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-sage-500 focus:border-transparent"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyPress={handleKeyPress}
              />
            </div>

            <button
              disabled={loading}
              className="w-full bg-sage-500 text-white py-3 rounded-lg font-semibold hover:bg-sage-600 disabled:opacity-60 disabled:cursor-not-allowed transition-colors shadow-md mt-6"
              onClick={signIn}
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="w-5 h-5 border-3 border-white border-t-transparent rounded-full animate-spin"></span>
                  <span>Signing in...</span>
                </span>
              ) : (
                'Sign In'
              )}
            </button>
          </div>

          <div className="mt-6 text-center">
            <p className="text-sm text-sage-600">
              Don&apos;t have an account?{' '}
              <Link href="/onboarding" className="text-sage-600 font-semibold hover:text-sage-800 underline">
                Sign up
              </Link>
            </p>
          </div>
        </div>

        <p className="text-center text-xs text-sage-500 mt-6">
          By signing in, you agree to analyze products safely
        </p>
      </div>
    </div>
  );
}
