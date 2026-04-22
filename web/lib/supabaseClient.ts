// web/lib/supabaseClient.ts
// Browser-side Supabase client configured for Next.js (Pages Router)
// Uses @supabase/ssr's createBrowserClient which stores sessions in COOKIES (for server-side auth)
// and uses localStorage for PKCE code_verifier (for email confirmation flow)

import { createBrowserClient } from "@supabase/ssr";

const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export default supabase;
