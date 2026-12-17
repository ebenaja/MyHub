import { createClient } from "@supabase/supabase-js";
import { isTauri } from "@tauri-apps/api/core";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error("Konfigurasi Supabase belum lengkap.");
}

export const supabase = createClient(
  supabaseUrl,
  supabaseKey,
  {
    auth: {
      flowType: "pkce",
      autoRefreshToken: true,
      persistSession: true,
      // Web deployments receive the PKCE code in the browser URL after email
      // confirmation. Desktop handles its custom-scheme callback explicitly.
      detectSessionInUrl: !isTauri(),
    },
  }
);
