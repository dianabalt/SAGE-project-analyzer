import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import supabase from "../../lib/supabaseClient";

export default function AuthCallback() {
  const router = useRouter();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resendEmail, setResendEmail] = useState("");
  const [resendStatus, setResendStatus] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    // Wait until router is ready and window is available
    if (!router.isReady || typeof window === "undefined") return;

    (async () => {
      try {
        console.log('[CALLBACK] Starting auth callback flow');
        console.log('[CALLBACK] Full URL:', window.location.href);

        // 1) Legacy hash tokens: #access_token=...&refresh_token=...
        if (window.location.hash) {
          console.log('[CALLBACK] Detected hash tokens (legacy flow)');
          const hash = window.location.hash.slice(1);
          const h = new URLSearchParams(hash);
          const access_token = h.get("access_token");
          const refresh_token = h.get("refresh_token");

          if (access_token && refresh_token) {
            console.log('[CALLBACK] Setting session with legacy tokens');
            const { error } = await supabase.auth.setSession({ access_token, refresh_token });
            if (error) throw error;
            window.history.replaceState({}, "", window.location.pathname);
            await router.replace("/onboarding");
            return;
          }
        }

        // 2) Error surfaced by Supabase (e.g., otp_expired)
        const s = new URLSearchParams(window.location.search);
        const urlError = s.get("error") || s.get("error_code");
        const urlErrorDesc = s.get("error_description");

        if (urlError || urlErrorDesc) {
          console.log('[CALLBACK] Error in URL params:', urlError, urlErrorDesc);
          setErrorMsg(urlErrorDesc || urlError || "Authentication failed.");
          return;
        }

        // 3) No recognized auth flow - redirect to login with message
        console.log('[CALLBACK] No recognized authentication flow detected');
        console.log('[CALLBACK] Note: SAGE now uses OTP codes instead of email confirmation links');
        setErrorMsg(
          'This confirmation link is no longer valid. SAGE now uses verification codes instead of links. ' +
          'Please log in and request a new verification code if needed.'
        );
      } catch (e: any) {
        console.error('[CALLBACK] Fatal error:', e);
        setErrorMsg(e?.message || "Authentication callback failed.");
      }
    })();
  }, [router]);

  const resendConfirmation = async () => {
    if (!resendEmail) {
      setResendStatus("Enter the email you used to sign up.");
      return;
    }
    setResending(true);
    setResendStatus(null);

    const { error } = await supabase.auth.resend({
      type: "signup",
      email: resendEmail,
    });

    setResending(false);
    setResendStatus(error ? `Resend failed: ${error.message}` : "Verification code sent! Check your inbox and enter the code on the login page.");
  };

  return (
    <div className="min-h-screen bg-sage-bg flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-8 border border-sage-200">
        {!errorMsg ? (
          <p className="text-sage-700">Finishing sign-in…</p>
        ) : (
          <>
            <h1 className="text-xl font-semibold text-sage-800 mb-2">Auth Error</h1>
            <p className="text-sage-600 mb-4">{errorMsg}</p>

            {(errorMsg.toLowerCase().includes("expired") ||
              errorMsg.toLowerCase().includes("invalid") ||
              errorMsg.toLowerCase().includes("otp")) && (
              <div className="space-y-3">
                <label className="block text-sm font-medium text-sage-700">
                  Re-enter your email to resend verification code:
                </label>
                <input
                  type="email"
                  className="w-full border border-sage-300 rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-sage-500 focus:border-transparent"
                  placeholder="you@example.com"
                  value={resendEmail}
                  onChange={(e) => setResendEmail(e.target.value)}
                />
                <button
                  className="w-full bg-sage-500 text-white py-3 rounded-lg font-semibold hover:bg-sage-600 disabled:opacity-60 disabled:cursor-not-allowed transition-colors shadow-md"
                  onClick={resendConfirmation}
                  disabled={resending}
                >
                  {resending ? "Sending…" : "Send Verification Code"}
                </button>
                {resendStatus && <p className="text-sage-600">{resendStatus}</p>}
              </div>
            )}

            <button
              className="w-full mt-4 text-sage-600 font-semibold hover:text-sage-800 underline"
              onClick={() => router.replace("/login")}
            >
              Return to login
            </button>
          </>
        )}
      </div>
    </div>
  );
}
