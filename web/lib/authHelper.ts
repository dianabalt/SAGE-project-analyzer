// web/lib/authHelper.ts
// Shared authentication helper for API routes
// Supports both cookie-based auth (web app) and Bearer token auth (extension)

import type { NextApiRequest, NextApiResponse } from 'next';
import { getSupabaseServer } from './supabaseServer';
import type { User } from '@supabase/supabase-js';

/**
 * Get authenticated user from request
 * Tries cookie auth first (web), then Bearer token (extension)
 *
 * @param req - Next.js API request
 * @param res - Next.js API response
 * @returns User object if authenticated, null otherwise
 */
export async function getAuthenticatedUser(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<User | null> {
  const supabase = getSupabaseServer(req, res);

  // Try cookie-based auth first (web app)
  const cookieAuth = await supabase.auth.getUser();
  if (cookieAuth.data.user) {
    return cookieAuth.data.user;
  }

  // Try Authorization header (extension)
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7);

    // Create temporary client to verify the token
    const { createClient } = await import('@supabase/supabase-js');
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const supabaseAdmin = createClient(supabaseUrl, supabaseKey);

    const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);
    if (user && !error) {
      return user;
    }
  }

  return null;
}
