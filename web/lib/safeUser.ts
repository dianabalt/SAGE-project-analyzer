// web/lib/safeUser.ts
// Helper that never throws when there is no session.

import supabase from "./supabaseClient";

export async function getOptionalUser() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { user: null };

  const { data: { user }, error } = await supabase.auth.getUser();
  if (error) {
    console.error("[safeUser] getUser error:", error.message);
    return { user: null };
  }
  return { user };
}
