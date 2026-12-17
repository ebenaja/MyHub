
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  getCurrent,
  onOpenUrl,
} from "@tauri-apps/plugin-deep-link";

import { supabase } from "./supabaseClient";

const AUTH_CALLBACK_URL = "myhub://auth/callback";

// Mencegah authorization code yang sama diproses dua kali.
const processedCodes = new Set<string>();

export async function signInWithGoogle(): Promise<void> {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: AUTH_CALLBACK_URL,
      skipBrowserRedirect: true,
    },
  });

  if (error) {
    throw error;
  }

  if (!data.url) {
    throw new Error("Google authentication URL tidak tersedia.");
  }

  // Buka halaman autentikasi menggunakan browser eksternal.
  await openUrl(data.url);
}

async function processAuthCallback(rawUrl: string): Promise<void> {
  let callback: URL;

  try {
    callback = new URL(rawUrl);
  } catch {
    console.warn("Deep link bukan URL yang valid:", rawUrl);
    return;
  }

  // Pastikan hanya callback MyHub yang diproses.
  if (
    callback.protocol !== "myhub:" ||
    callback.hostname !== "auth" ||
    callback.pathname !== "/callback"
  ) {
    return;
  }

  const returnedError =
    callback.searchParams.get("error_description") ||
    callback.searchParams.get("error");

  if (returnedError) {
    throw new Error(returnedError);
  }

  const code = callback.searchParams.get("code");

  if (!code) {
    throw new Error("Authorization code tidak ditemukan.");
  }

  if (processedCodes.has(code)) {
    return;
  }

  processedCodes.add(code);

  const { error } =
    await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    processedCodes.delete(code);
    throw error;
  }

  console.log("MyHub Google authentication successful.");
}

export async function listenForAuthCallback(
  onError: (error: unknown) => void
): Promise<() => void> {
  const handleUrls = (urls: string[]) => {
    void (async () => {
      for (const url of urls) {
        await processAuthCallback(url);
      }
    })().catch(onError);
  };

  // Daftarkan listener terlebih dahulu.
  const unlisten = await onOpenUrl(handleUrls);

  try {
    // Periksa apakah aplikasi dibuka melalui deep link.
    const currentUrls = await getCurrent();

    if (currentUrls?.length) {
      handleUrls(currentUrls);
    }
  } catch (error) {
    unlisten();
    throw error;
  }

  return unlisten;
}