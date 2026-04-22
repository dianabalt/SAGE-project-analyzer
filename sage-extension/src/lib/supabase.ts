// Supabase client for Chrome Extension

import { createClient } from '@supabase/supabase-js';
import { storage } from './storage';

// Supabase credentials from environment variables
// These are loaded from .env file at build time (gitignored)
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'YOUR_SUPABASE_URL_HERE';
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'YOUR_SUPABASE_ANON_KEY_HERE';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: {
      getItem: async (key: string) => {
        try {
          console.log('[Supabase Storage] getItem called for key:', key);

          if (key !== 'sb-auth-token') {
            console.log('[Supabase Storage] Ignoring non-auth key:', key);
            return null;
          }

          const session = await storage.getSession();
          console.log('[Supabase Storage] Retrieved session from storage:', {
            hasSession: !!session,
            userId: session?.user?.id,
            hasAccessToken: !!session?.access_token,
            hasRefreshToken: !!session?.refresh_token
          });

          if (!session) {
            console.log('[Supabase Storage] No session found in storage');
            return null;
          }

          // [SUCCESS] SIMPLIFIED: Just serialize and return - let Supabase handle validation
          // Don't clear session here as it may be in an intermediate state during auth
          const serialized = JSON.stringify(session);
          console.log('[Supabase Storage] [SUCCESS] Returning session, length:', serialized.length);
          return serialized;
        } catch (error) {
          console.error('[Supabase Storage] [ERROR] Error in getItem:', error);
          // Don't clear session on error - may be temporary
          return null;
        }
      },
      setItem: async (key: string, value: string) => {
        try {
          console.log('[Supabase Storage] setItem called for key:', key, 'value length:', value?.length);

          if (key !== 'sb-auth-token') {
            console.log('[Supabase Storage] Ignoring non-auth key:', key);
            return;
          }

          const session = JSON.parse(value);

          // [SUCCESS] SIMPLIFIED: Log warning but still save - Supabase may save partial sessions during auth flow
          if (!session?.access_token || !session?.refresh_token) {
            console.warn('[Supabase Storage] [WARNING] Saving session with missing tokens (may be intermediate state):', {
              hasAccessToken: !!session?.access_token,
              hasRefreshToken: !!session?.refresh_token
            });
          }

          await storage.setSession(session);
          console.log('[Supabase Storage] [SUCCESS] Session saved to storage, userId:', session?.user?.id);
        } catch (error) {
          console.error('[Supabase Storage] [ERROR] Error in setItem:', error);
        }
      },
      removeItem: async (key: string) => {
        try {
          console.log('[Supabase Storage] removeItem called for key:', key);

          if (key === 'sb-auth-token') {
            await storage.setSession(null);
            console.log('[Supabase Storage] [SUCCESS] Session removed from storage');
          }
        } catch (error) {
          console.error('[Supabase Storage] [ERROR] Error in removeItem:', error);
        }
      },
    },
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    // [SUCCESS] REMOVED flowType: 'pkce' - incompatible with Chrome extension storage
    // Using implicit/password flow instead (compatible with OTP system)
  },
});

// Set up auth state change listener to keep session in sync
supabase.auth.onAuthStateChange(async (event, session) => {
  console.log('[Supabase] Auth state changed:', event, session ? 'Session exists' : 'No session');

  if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
    if (session) {
      await storage.setSession(session);
      console.log('[Supabase] Session updated in storage');
    }
  } else if (event === 'SIGNED_OUT') {
    await storage.setSession(null);
    console.log('[Supabase] Session cleared from storage');
  } else if (event === 'USER_UPDATED' && session) {
    await storage.setSession(session);
    console.log('[Supabase] User updated, session saved');
  }
});

export async function initializeAuth() {
  console.log('[Supabase] [AUTH] Initializing auth...');

  try {
    const session = await storage.getSession();

    if (!session) {
      console.log('[Supabase] [INFO] No stored session found - user needs to log in');
      return null;
    }

    console.log('[Supabase] 📦 Found stored session:', {
      userId: session.user?.id,
      email: session.user?.email,
      hasAccessToken: !!session.access_token,
      hasRefreshToken: !!session.refresh_token,
      expiresAt: new Date(session.expires_at! * 1000).toISOString()
    });

    // Validate session structure
    if (!session.access_token || !session.refresh_token) {
      console.error('[Supabase] [ERROR] Invalid session structure (missing tokens), clearing...');
      await storage.setSession(null);
      return null;
    }

    // Try to restore session (this will automatically refresh if expired)
    console.log('[Supabase] 🔄 Attempting to restore session...');
    const { data, error } = await supabase.auth.setSession({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    });

    if (error) {
      console.error('[Supabase] [WARNING] Failed to restore session:', error.message);

      // If session is invalid, try to refresh it explicitly
      if (session.refresh_token) {
        console.log('[Supabase] 🔄 Attempting to refresh session with refresh token...');
        const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession({
          refresh_token: session.refresh_token
        });

        if (refreshData.session) {
          console.log('[Supabase] [SUCCESS] Session refreshed successfully');
          await storage.setSession(refreshData.session);
          return refreshData.user;
        } else {
          console.error('[Supabase] [ERROR] Failed to refresh session:', refreshError?.message);
        }
      }

      // Clear invalid session
      console.log('[Supabase] [DELETE] Clearing invalid session from storage');
      await storage.setSession(null);
      return null;
    }

    console.log('[Supabase] [SUCCESS] Session restored successfully:', {
      userId: data.user?.id,
      email: data.user?.email,
      emailConfirmed: !!data.user?.email_confirmed_at
    });

    // Update stored session in case it was refreshed
    if (data.session) {
      await storage.setSession(data.session);
      console.log('[Supabase] [SAVE] Updated session in storage');
    }

    return data.user;
  } catch (error: any) {
    console.error('[Supabase] [ERROR] Exception during auth initialization:', error);
    // Clear potentially corrupted session
    await storage.setSession(null);
    return null;
  }
}

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) throw error;

  if (data.session) {
    await storage.setSession(data.session);
  }

  return data.user;
}

export async function signOut() {
  await supabase.auth.signOut();
  await storage.clear();
}

// Helper function to check if session exists (simplified to avoid false positives)
export async function ensureValidSession(): Promise<boolean> {
  const { data: { session }, error } = await supabase.auth.getSession();

  if (error) {
    console.error('[Supabase] Error getting session:', error.message);
    return false;
  }

  if (!session) {
    console.warn('[Supabase] No active session found');
    return false;
  }

  console.log('[Supabase] ✓ Active session found');
  return true;
}
