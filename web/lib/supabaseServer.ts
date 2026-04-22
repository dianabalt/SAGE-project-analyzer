// web/lib/supabaseServer.ts
// Server-side helpers for API routes and getServerSideProps in the Pages Router.

import type { NextApiRequest, NextApiResponse } from "next";
import type { GetServerSidePropsContext } from "next";
import { createServerClient } from "@supabase/ssr";
import { serialize } from "cookie";

const defaultCookieOptions = {
  path: "/",
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
};

export function createServerSupabaseApi(req: NextApiRequest, res: NextApiResponse) {
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => {
          return Object.keys(req.cookies || {})
            .map((name) => ({
              name,
              value: req.cookies[name] || '',
            }))
            .filter((cookie) => cookie.value !== '');
        },
        setAll: (cookiesToSet) => {
          res.setHeader(
            "Set-Cookie",
            cookiesToSet.map(({ name, value, options }) =>
              serialize(name, value, { ...defaultCookieOptions, ...options })
            )
          );
        },
      },
    }
  );
}

export function createServerSupabaseGSSP(ctx: GetServerSidePropsContext) {
  const { req, res } = ctx;
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => {
          return Object.keys((req as any).cookies || {})
            .map((name) => ({
              name,
              value: (req as any).cookies[name] || '',
            }))
            .filter((cookie) => cookie.value !== '');
        },
        setAll: (cookiesToSet) => {
          res.setHeader(
            "Set-Cookie",
            cookiesToSet.map(({ name, value, options }) =>
              serialize(name, value, { ...defaultCookieOptions, ...options })
            )
          );
        },
      },
    }
  );
}

// Legacy alias for backwards compatibility
export const getSupabaseServer = createServerSupabaseApi;
