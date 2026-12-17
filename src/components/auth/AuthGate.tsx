import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { isTauri } from "@tauri-apps/api/core";

import { supabase } from "../../services/supabaseClient";
import {
  listenForAuthCallback,
  signInWithGoogle,
} from "../../services/authService";
import LoginPage from "./LoginPage";

const DESKTOP_AUTH_CALLBACK_URL = "myhub://auth/callback";

function getAuthCallbackUrl(): string {
  return isTauri() ? DESKTOP_AUTH_CALLBACK_URL : window.location.origin;
}

type AuthAction = "signin" | "signup" | "google" | "reset" | "update-password" | null;

interface AuthContextValue {
  user: User;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function getErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const normalized = message.toLowerCase();
  const code =
    error && typeof error === "object" && "code" in error
      ? String(error.code).toLowerCase()
      : "";

  if (code === "invalid_credentials" || normalized.includes("invalid login credentials")) {
    return "Email atau password salah. Pastikan akun terdaftar di project Supabase MyHub yang benar.";
  }

  if (code === "email_not_confirmed" || normalized.includes("email not confirmed")) {
    return "Email belum dikonfirmasi. Periksa inbox email kamu dan klik tautan konfirmasi.";
  }

  if (code === "weak_password" || normalized.includes("password should be at least")) {
    return "Password belum memenuhi panjang minimum yang ditetapkan.";
  }

  if (normalized.includes("password is too short")) {
    return "Password terlalu pendek. Gunakan minimal 8 karakter.";
  }

  if (code === "user_already_exists" || normalized.includes("user already registered")) {
    return "Email ini sudah terdaftar. Silakan masuk menggunakan email dan password.";
  }

  if (code === "provider_disabled" || normalized.includes("provider is not enabled")) {
    return "Login Google belum diaktifkan pada Supabase project MyHub.";
  }

  if (code === "access_denied" || normalized.includes("access_denied")) {
    return "Login Google dibatalkan. Kamu bisa mencoba lagi kapan saja.";
  }

  if (normalized.includes("rate limit")) {
    return "Terlalu banyak percobaan. Tunggu beberapa saat sebelum mencoba kembali.";
  }

  return message || "Terjadi kesalahan autentikasi. Silakan coba kembali.";
}

export function AuthGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [action, setAction] = useState<AuthAction>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const passwordRecoveryRef = useRef(false);

  function setPasswordRecoveryState(value: boolean) {
    passwordRecoveryRef.current = value;
    setPasswordRecovery(value);
  }

  useEffect(() => {
    let disposed = false;
    let authEventReceived = false;
    let unlistenDeepLink: (() => void) | undefined;

    // Register auth state listener before restoring the persisted session.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (disposed) return;

      authEventReceived = true;
      setUser(session?.user ?? null);
      if (event === "PASSWORD_RECOVERY") {
        setPasswordRecoveryState(true);
      } else if (event === "SIGNED_IN" && !passwordRecoveryRef.current) {
        setPasswordRecoveryState(false);
      }
      setInitializing(false);
    });

    async function initializeAuth() {
      // Deep links are still needed for PKCE email-confirmation callbacks.
      // Normal email/password sign-in does not depend on a browser callback.
      try {
        const unlisten = await listenForAuthCallback((error) => {
          if (disposed) return;
          console.error("Authentication callback failed:", error);
          setAuthError(getErrorMessage(error));
        });

        if (disposed) {
          unlisten();
        } else {
          unlistenDeepLink = unlisten;
        }
      } catch (error) {
        // Do not block ordinary email/password sign-in if deep-link setup fails.
        console.error("Could not initialize email confirmation callback:", error);
      }

      try {
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession();

        if (error) throw error;

        // Avoid replacing a newer session emitted while getSession was pending.
        if (!disposed && !authEventReceived) {
          setUser(session?.user ?? null);
        }
      } catch (error) {
        console.error("Authentication initialization failed:", error);
        if (!disposed) {
          setAuthError(getErrorMessage(error));
        }
      } finally {
        if (!disposed) {
          setInitializing(false);
        }
      }
    }

    void initializeAuth();

    return () => {
      disposed = true;
      unlistenDeepLink?.();
      subscription.unsubscribe();
    };
  }, []);

  async function handleSignIn(email: string, password: string): Promise<void> {
    setAuthError(null);
    setAuthNotice(null);
    setAction("signin");

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) throw error;
      if (!data.user) {
        throw new Error("Supabase tidak mengembalikan data pengguna.");
      }

      setUser(data.user);
    } catch (error) {
      console.error("Email/password sign-in failed:", error);
      setAuthError(getErrorMessage(error));
      throw error;
    } finally {
      setAction(null);
    }
  }

  async function handleSignUp(
    fullName: string,
    email: string,
    password: string,
  ): Promise<void> {
    setAuthError(null);
    setAuthNotice(null);
    setAction("signup");

    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            name: fullName.trim(),
          },
          emailRedirectTo: getAuthCallbackUrl(),
        },
      });

      if (error) throw error;

      if (data.session && data.user) {
        setUser(data.user);
        setAuthNotice("Akun berhasil dibuat. Selamat datang di MyHub.");
      } else {
        setAuthNotice(
          "Pendaftaran berhasil dikirim. Periksa inbox email kamu, lalu klik tautan konfirmasi sebelum masuk ke MyHub.",
        );
      }
    } catch (error) {
      console.error("Email/password sign-up failed:", error);
      setAuthError(getErrorMessage(error));
      throw error;
    } finally {
      setAction(null);
    }
  }

  async function handleGoogleSignIn(): Promise<void> {
    setAuthError(null);
    setAuthNotice(null);
    setAction("google");

    try {
      await signInWithGoogle();
    } catch (error) {
      setAuthError(getErrorMessage(error));
    } finally {
      setAction(null);
    }
  }

  async function handlePasswordReset(email: string): Promise<void> {
    setAuthError(null);
    setAuthNotice(null);
    setAction("reset");

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        { redirectTo: getAuthCallbackUrl() },
      );
      if (error) throw error;
      setAuthNotice("Jika email terdaftar, tautan untuk mengatur ulang password akan dikirim ke inbox kamu.");
    } catch (error) {
      setAuthError(getErrorMessage(error));
      throw error;
    } finally {
      setAction(null);
    }
  }

  async function handleUpdatePassword(password: string): Promise<void> {
    setAuthError(null);
    setAuthNotice(null);
    setAction("update-password");

    try {
      const { data, error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      if (!data.user) throw new Error("Supabase tidak mengembalikan data pengguna.");
      setPasswordRecoveryState(false);
      setUser(data.user);
    } catch (error) {
      setAuthError(getErrorMessage(error));
      throw error;
    } finally {
      setAction(null);
    }
  }

  async function signOut(): Promise<void> {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    setUser(null);
    setAuthError(null);
    setAuthNotice(null);
  }

  if (initializing) {
    return (
      <div className="auth-loading">
        <div className="auth-loading-spinner" />
        <span>Preparing your MyHub workspace...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        onSignIn={handleSignIn}
        onSignUp={handleSignUp}
        onGoogleSignIn={handleGoogleSignIn}
        onPasswordReset={handlePasswordReset}
        onUpdatePassword={handleUpdatePassword}
        passwordRecovery={passwordRecovery}
        loading={action !== null}
        loadingAction={action}
        error={authError}
        notice={authNotice}
        onClearFeedback={() => {
          setAuthError(null);
          setAuthNotice(null);
        }}
      />
    );
  }

  return (
    <AuthContext.Provider value={{ user, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthGate.");
  }

  return context;
}
