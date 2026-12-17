import { useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Command,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  UserRound,
} from "lucide-react";
import "./LoginPage.css";

type AuthAction = "signin" | "signup" | "google" | "reset" | "update-password" | null;

interface LoginPageProps {
  onSignIn: (email: string, password: string) => Promise<void>;
  onSignUp: (fullName: string, email: string, password: string) => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
  onPasswordReset: (email: string) => Promise<void>;
  onUpdatePassword: (password: string) => Promise<void>;
  passwordRecovery: boolean;
  loading: boolean;
  loadingAction: AuthAction;
  error: string | null;
  notice: string | null;
  onClearFeedback: () => void;
}

export default function LoginPage({
  onSignIn,
  onSignUp,
  onGoogleSignIn,
  onPasswordReset,
  onUpdatePassword,
  passwordRecovery,
  loading,
  loadingAction,
  error,
  notice,
  onClearFeedback,
}: LoginPageProps) {
  const [mode, setMode] = useState<AuthAction>("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const isSignUp = mode === "signup";

  async function handleForgotPassword() {
    setLocalError(null);
    onClearFeedback();
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setLocalError("Masukkan alamat email yang valid terlebih dahulu.");
      return;
    }
    try {
      await onPasswordReset(email);
    } catch {
      // The authentication error is displayed by AuthGate.
    }
  }

  async function handleGoogleSignIn() {
    setLocalError(null);
    onClearFeedback();
    try {
      await onGoogleSignIn();
    } catch {
      // The authentication error is displayed by AuthGate.
    }
  }

  function changeMode(nextMode: AuthAction) {
    if (!nextMode || loading) return;
    setMode(nextMode);
    setLocalError(null);
    onClearFeedback();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError(null);
    onClearFeedback();

    const normalizedEmail = email.trim().toLowerCase();

    if (passwordRecovery) {
      if (newPassword.length < 8) {
        setLocalError("Gunakan password minimal 8 karakter.");
        return;
      }
      if (newPassword !== confirmNewPassword) {
        setLocalError("Konfirmasi password tidak sama.");
        return;
      }
      try {
        await onUpdatePassword(newPassword);
      } catch {
        // The authentication error is displayed by AuthGate.
      }
      return;
    }

    if (isSignUp) {
      if (fullName.trim().length < 2) {
        setLocalError("Masukkan nama lengkap minimal 2 karakter.");
        return;
      }

      if (password.length < 8) {
        setLocalError("Gunakan password minimal 8 karakter.");
        return;
      }

      if (password !== confirmPassword) {
        setLocalError("Konfirmasi password tidak sama.");
        return;
      }

      try {
        await onSignUp(fullName, normalizedEmail, password);
        setPassword("");
        setConfirmPassword("");
      } catch {
        // The authentication error is displayed by AuthGate.
      }

      return;
    }

    try {
      await onSignIn(normalizedEmail, password);
    } catch {
      // The authentication error is displayed by AuthGate.
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-background-shape auth-shape-one" />
      <div className="auth-background-shape auth-shape-two" />

      <section className="auth-card" aria-labelledby="auth-heading">
        <div className="auth-brand">
          <div className="auth-brand-icon">
            <Command size={25} strokeWidth={2.5} />
          </div>
          <div>
            <h1>MyHub<span>.</span></h1>
            <p>YOUR PERSONAL SPACE</p>
          </div>
        </div>

        <div className="auth-content">
          <div className="auth-eyebrow">
            <Sparkles size={15} />
            <span>YOUR WORKSPACE, ONE PLACE</span>
          </div>

          <h2 id="auth-heading">
            {passwordRecovery ? "Set a new password." : isSignUp ? "Create your account." : "Welcome back."}
          </h2>
          <p className="auth-description">
            {passwordRecovery
              ? "Choose a new password for your MyHub account."
              : isSignUp
              ? "Create a MyHub account to organize your activities, schedules, notes, and personal finances."
              : "Sign in to continue managing your personal workspace."}
          </p>

          {!passwordRecovery && <div className="auth-mode-switch" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={!isSignUp}
              className={!isSignUp ? "active" : ""}
              onClick={() => changeMode("signin")}
              disabled={loading}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isSignUp}
              className={isSignUp ? "active" : ""}
              onClick={() => changeMode("signup")}
              disabled={loading}
            >
              Create account
            </button>
          </div>}

          <form className="auth-form" onSubmit={(event) => void handleSubmit(event)}>
            {passwordRecovery ? (
              <>
                <label className="auth-field">
                  <span>New password</span>
                  <div className="auth-input-wrap">
                    <LockKeyhole size={17} aria-hidden="true" />
                    <input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="At least 8 characters" autoComplete="new-password" minLength={8} maxLength={72} required disabled={loading} />
                  </div>
                </label>
                <label className="auth-field">
                  <span>Confirm new password</span>
                  <div className="auth-input-wrap">
                    <LockKeyhole size={17} aria-hidden="true" />
                    <input type="password" value={confirmNewPassword} onChange={(event) => setConfirmNewPassword(event.target.value)} placeholder="Repeat your new password" autoComplete="new-password" minLength={8} maxLength={72} required disabled={loading} />
                  </div>
                </label>
              </>
            ) : isSignUp && (
              <label className="auth-field">
                <span>Full name</span>
                <div className="auth-input-wrap">
                  <UserRound size={17} aria-hidden="true" />
                  <input
                    type="text"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    placeholder="Your full name"
                    autoComplete="name"
                    minLength={2}
                    maxLength={80}
                    required
                    disabled={loading}
                  />
                </div>
              </label>
            )}

            {!passwordRecovery && <label className="auth-field">
              <span>Email address</span>
              <div className="auth-input-wrap">
                <Mail size={17} aria-hidden="true" />
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="name@example.com"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={254}
                  required
                  disabled={loading}
                />
              </div>
            </label>}

            {!passwordRecovery && <label className="auth-field">
              <span>Password</span>
              <div className="auth-input-wrap">
                <LockKeyhole size={17} aria-hidden="true" />
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={isSignUp ? "At least 8 characters" : "Enter your password"}
                  autoComplete={isSignUp ? "new-password" : "current-password"}
                  minLength={isSignUp ? 8 : 1}
                  maxLength={72}
                  required
                  disabled={loading}
                />
                <button
                  className="auth-password-toggle"
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>}

            {!passwordRecovery && !isSignUp && (
              <div className="auth-forgot-row">
                <button type="button" onClick={() => void handleForgotPassword()} disabled={loading}>
                  <RotateCcw size={13} />
                  Forgot password?
                </button>
              </div>
            )}

            {!passwordRecovery && isSignUp && (
              <label className="auth-field">
                <span>Confirm password</span>
                <div className="auth-input-wrap">
                  <LockKeyhole size={17} aria-hidden="true" />
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    placeholder="Repeat your password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={72}
                    required
                    disabled={loading}
                  />
                  <button
                    className="auth-password-toggle"
                    type="button"
                    onClick={() => setShowConfirmPassword((value) => !value)}
                    aria-label={showConfirmPassword ? "Hide confirmation password" : "Show confirmation password"}
                    tabIndex={-1}
                  >
                    {showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </label>
            )}

            {(localError || error) && (
              <div className="auth-error" role="alert">
                {localError || error}
              </div>
            )}

            {notice && (
              <div className="auth-notice" role="status">
                <CheckCircle2 size={17} />
                <span>{notice}</span>
              </div>
            )}

            <button className="auth-submit-button" type="submit" disabled={loading}>
              {loading ? (
                <span className="auth-button-spinner" />
              ) : (
                <LockKeyhole size={17} />
              )}
              <span>
                {loading
                  ? loadingAction === "signup" ? "Creating account..." : "Signing in..."
                  : passwordRecovery ? "Update password" : isSignUp ? "Create account" : "Sign in"}
              </span>
            </button>
          </form>

          {!passwordRecovery && (
            <div className="auth-oauth">
              <div className="auth-divider"><span>OR CONTINUE WITH</span></div>
              <button className="auth-google-button" type="button" onClick={() => void handleGoogleSignIn()} disabled={loading}>
                {loading && loadingAction === "google" ? <span className="auth-button-spinner" /> : <span className="auth-google-mark" aria-hidden="true">G</span>}
                <span>{loading && loadingAction === "google" ? "Opening Google..." : "Continue with Google"}</span>
              </button>
            </div>
          )}

          <div className="auth-security">
            <ShieldCheck size={16} />
            <span>Secure authentication powered by Supabase.</span>
          </div>
        </div>

        <footer className="auth-footer">
          <span>MYHUB © 2026</span>
          <span>MADE FOR YOUR EVERYDAY LIFE</span>
        </footer>
      </section>
    </main>
  );
}
