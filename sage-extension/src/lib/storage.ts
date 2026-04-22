// Chrome storage wrapper with TypeScript support

import { Session } from '../types';

export const storage = {
  async getSession(): Promise<Session | null> {
    const result = await chrome.storage.local.get('session');
    return result.session || null;
  },

  async setSession(session: Session | null): Promise<void> {
    if (session) {
      await chrome.storage.local.set({ session });
    } else {
      await chrome.storage.local.remove('session');
    }
  },

  // NOTE: Scan history is now stored in the database (Supabase products table) per user
  // The extension fetches history from /api/extension/history endpoint
  // Only session data is stored in chrome.storage.local for authentication

  async clear(): Promise<void> {
    await chrome.storage.local.clear();
  }
};
