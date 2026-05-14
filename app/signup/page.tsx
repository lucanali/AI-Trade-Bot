"use client";

import { FormEvent, Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { Check, Eye, EyeOff, Loader2, Lock, Mail, Shield, Sparkles, User, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { Button } from "../../components/ui/button";
import { useAuth } from "../../lib/context/AuthContext";
import { apiCall } from "../../lib/api";

/** Full onboarding journey shown on signup (current step = Account). */
const SIGNUP_FLOW_STEPS = ["Account", "Exchange", "Alerts", "Verify", "Dashboard"] as const;

export default function SignupPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState("");

  const canSubmit = useMemo(
    () => form.name && form.email && form.password && form.confirmPassword && !loading,
    [form, loading]
  );
  const passwordStrength = useMemo(() => {
    const value = form.password;
    if (value.length < 8) return { label: "Weak", width: "33%", color: "bg-red-500" };
    const hasLetters = /[a-zA-Z]/.test(value);
    const hasNumbers = /\d/.test(value);
    const hasSpecial = /[^a-zA-Z0-9]/.test(value);
    if (hasLetters && hasNumbers && hasSpecial) {
      return { label: "Strong", width: "100%", color: "bg-green-500" };
    }
    if (hasLetters && hasNumbers) {
      return { label: "Medium", width: "66%", color: "bg-orange-500" };
    }
    return { label: "Weak", width: "33%", color: "bg-red-500" };
  }, [form.password]);

  const validate = () => {
    const nextErrors: Record<string, string> = {};
    if (!form.name.trim()) nextErrors.name = "Name is required.";
    if (!form.email.trim()) nextErrors.email = "Email is required.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) nextErrors.email = "Enter a valid email address.";
    if (!form.password) nextErrors.password = "Password is required.";
    else if (form.password.length < 8) nextErrors.password = "Password must be at least 8 characters.";
    if (!form.confirmPassword) nextErrors.confirmPassword = "Confirm your password.";
    else if (form.password !== form.confirmPassword) nextErrors.confirmPassword = "Passwords do not match.";
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setGeneralError("");
    if (!validate()) return;

    setLoading(true);
    try {
      const response = await apiCall("/api/auth/signup", {
        method: "POST",
        body: {
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
        },
      });

      const data = (await response.json()) as {
        message?: string;
        token?: string;
        user?: { id: string; name: string; email: string; isOnboarded: boolean };
      };

      if (response.status === 409) {
        setErrors((prev) => ({ ...prev, email: data.message ?? "Email already exists." }));
        return;
      }

      if (response.status !== 201 || !data.token || !data.user) {
        setGeneralError(data.message ?? "Unable to create account.");
        return;
      }

      login(data.token, data.user);
      router.push("/onboarding");
    } catch {
      setGeneralError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="signup-page">
      <div className="signup-overlay" />
      <div className="signup-grid" />
      <div className="signup-wrap">
        <nav className="steps" aria-label="Onboarding steps">
          <div className="steps-inner">
            {SIGNUP_FLOW_STEPS.map((label, index) => {
              const isActive = index === 0;
              return (
                <Fragment key={label}>
                  <div className="step-cluster">
                    <span className={`step-dot ${isActive ? "is-active" : ""}`}>
                      {isActive ? <Check size={12} strokeWidth={2.5} /> : index + 1}
                    </span>
                    <span className="step-label">{label}</span>
                  </div>
                  {index < SIGNUP_FLOW_STEPS.length - 1 ? <div className="step-line" aria-hidden /> : null}
                </Fragment>
              );
            })}
          </div>
        </nav>

        <div className="signup-panel">
          <Card className="signup-card">
            <CardHeader>
              <div className="signup-card-head">
                <CardTitle>Create account</CardTitle>
                <div className="signup-onboarding-row">
                  <Zap size={20} color="#9db7ff" aria-hidden />
                  <span className="signup-onboarding-label">Onboarding</span>
                </div>
                <CardDescription>Set up account details before connecting your exchange.</CardDescription>
              </div>
              <div className="divider" />
            </CardHeader>
            <CardContent>
              <form onSubmit={onSubmit} className="form">
                {generalError ? <div className="error-banner">{generalError}</div> : null}
                <div className="field">
                  <label>Full name</label>
                  <div className="input-wrap">
                    <span className="input-rail" aria-hidden>
                      <User size={17} strokeWidth={2} />
                    </span>
                    <input
                      className="input"
                      placeholder="John Doe"
                      value={form.name}
                      onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                    />
                  </div>
                  {errors.name ? <p className="field-error">{errors.name}</p> : null}
                </div>
                <div className="field">
                  <label>Email address</label>
                  <div className="input-wrap">
                    <span className="input-rail" aria-hidden>
                      <Mail size={17} strokeWidth={2} />
                    </span>
                    <input
                      type="email"
                      className="input"
                      placeholder="you@example.com"
                      value={form.email}
                      onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                    />
                  </div>
                  {errors.email ? <p className="field-error">{errors.email}</p> : null}
                </div>
                <div className="field">
                  <label>Password</label>
                  <div className="input-wrap">
                    <span className="input-rail" aria-hidden>
                      <Lock size={17} strokeWidth={2} />
                    </span>
                    <input
                      type={showPassword ? "text" : "password"}
                      className="input"
                      placeholder="Min 8 characters"
                      value={form.password}
                      onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                    />
                    <span className="input-suffix">
                      <button type="button" className="toggle" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((prev) => !prev)}>
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </span>
                  </div>
                  <div className="strength-wrap">
                    <div className="strength-track">
                      <div className={`strength-fill ${passwordStrength.color}`} style={{ width: passwordStrength.width }} />
                    </div>
                    <span className="strength-label">Strength: {passwordStrength.label}</span>
                  </div>
                  {errors.password ? <p className="field-error">{errors.password}</p> : null}
                </div>
                <div className="field">
                  <label>Confirm password</label>
                  <div className="input-wrap">
                    <span className="input-rail" aria-hidden>
                      <Lock size={17} strokeWidth={2} />
                    </span>
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      className="input"
                      placeholder="Repeat password"
                      value={form.confirmPassword}
                      onChange={(e) => setForm((prev) => ({ ...prev, confirmPassword: e.target.value }))}
                    />
                    <span className="input-suffix">
                      <button type="button" className="toggle" aria-label={showConfirmPassword ? "Hide password" : "Show password"} onClick={() => setShowConfirmPassword((prev) => !prev)}>
                        {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </span>
                  </div>
                  {form.confirmPassword && form.password !== form.confirmPassword ? (
                    <p className="field-error">Passwords do not match.</p>
                  ) : null}
                  {errors.confirmPassword ? <p className="field-error">{errors.confirmPassword}</p> : null}
                </div>
                <div className="notice">
                  <Shield size={14} />
                  Only account access is required to keep the portfolio secure.
                </div>
                <div className="action-row">
                  <Button variant="outline" type="button" asChild className="signup-signin-btn">
                    <Link href="/login">Sign in</Link>
                  </Button>
                  <Button type="submit" className="submit-btn" disabled={!canSubmit}>
                    <span className="submit-inner">
                      {loading ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />}
                      Continue
                    </span>
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
      <style jsx>{`
        .signup-page {
          box-sizing: border-box;
          width: 100%;
          min-height: 100dvh;
          background: #060c1a;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: calc(72px + 32px) 20px 32px;
          position: relative;
          overflow-x: hidden;
          overflow-y: auto;
        }
        .signup-overlay { position: absolute; inset: 0; background: radial-gradient(circle at top, rgba(34,75,154,0.22) 0%, rgba(6,12,26,0.96) 56%, rgba(6,12,26,1) 100%); pointer-events: none; }
        .signup-grid { position: absolute; inset: 0; background-image: linear-gradient(to right, rgba(148,163,184,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.07) 1px, transparent 1px); background-size: 56px 56px; opacity: .15; }
        .signup-wrap { position: relative; z-index: 1; width: min(580px, 100%); display: flex; flex-direction: column; align-items: stretch; gap: 22px; margin: 0 auto; }
        .steps {
          width: 100%;
          margin: 0;
          padding: 100px 0 50px;
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
          scrollbar-width: thin;
        }
        .steps-inner {
          display: flex;
          flex-direction: row;
          flex-wrap: nowrap;
          align-items: center;
          justify-content: center;
          gap: 0;
          width: max-content;
          min-width: 100%;
          margin: 0 auto;
        }
        .step-cluster {
          display: flex;
          flex-direction: row;
          align-items: center;
          gap: 6px;
          flex: 0 0 auto;
          color: #8b9fbd;
          font-size: 10px;
          text-transform: uppercase;
          letter-spacing: 0.06em;
        }
        .step-dot {
          width: 24px;
          height: 24px;
          border-radius: 999px;
          border: 1px solid #31445f;
          background: #16253f;
          color: #8ea7cb;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 11px;
          font-weight: 600;
          flex-shrink: 0;
        }
        .step-dot.is-active {
          background: linear-gradient(135deg, #9db7ff, #6f8ccf);
          color: #05112b;
          border-color: transparent;
        }
        .step-label { white-space: nowrap; margin: 0; }
        .step-line {
          flex: 1 1 16px;
          min-width: 10px;
          max-width: 48px;
          height: 1px;
          background: #2a3a53;
          align-self: center;
          flex-shrink: 1;
        }
        .signup-panel { width: 100%; }
        .signup-card {
          border-radius: 14px;
          border: 1px solid rgba(142, 171, 243, 0.22);
          background: rgba(10, 19, 38, 0.92);
          backdrop-filter: blur(10px);
          box-shadow: 0 22px 56px rgba(2, 6, 18, 0.55), inset 0 1px 0 rgba(148, 163, 184, 0.1);
        }
        :global(.signup-card .ui-card-header) { padding: 28px 30px 0; }
        :global(.signup-card .ui-card-content) { padding: 24px 30px 28px; display: flex; flex-direction: column; gap: 12px; }
        .signup-card-head {
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          width: 100%;
          gap: 0;
        }
        :global(.signup-card-head .ui-card-title) {
          margin: 0;
          width: 100%;
          text-align: center;
          color: #f8fafc;
          font-size: clamp(1.35rem, 4.2vw, 1.85rem);
          font-weight: 700;
          line-height: 1.12;
          letter-spacing: 0.02em;
          text-transform: uppercase;
        }
        .signup-onboarding-row {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          margin-top: 10px;
          color: #dbeafe;
        }
        .signup-onboarding-label {
          font-size: 12px;
          font-weight: 600;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          color: #e2e8f0;
        }
        :global(.signup-card-head .ui-card-description) {
          margin: 8px auto 0;
          width: 100%;
          max-width: 36ch;
          text-align: center;
          color: #94a3b8;
          font-size: 18px;
          line-height: 1.45;
          font-weight: 400;
        }
        .divider { margin-top: 16px; height: 1px; background: #22314b; }
        .form { display: flex; flex-direction: column; gap: 9px; }
        .field label { display: block; color: #e8ecf4; font-size: 12px; font-weight: 600; margin-bottom: 4px; letter-spacing: 0.01em; }
        .input-wrap {
          display: flex;
          align-items: stretch;
          min-height: 42px;
          border-radius: 9px;
          border: 1px solid rgba(100, 130, 180, 0.45);
          background: linear-gradient(180deg, rgba(15, 28, 52, 0.98) 0%, rgba(8, 16, 32, 0.99) 100%);
          box-shadow: inset 0 1px 0 rgba(200, 210, 230, 0.06), 0 8px 20px rgba(2, 6, 18, 0.42);
          transition: border-color 0.2s ease, box-shadow 0.2s ease;
          overflow: hidden;
        }
        .input-wrap:hover { border-color: rgba(130, 160, 210, 0.55); }
        .input-wrap:focus-within {
          border-color: #8eb8ff;
          box-shadow: inset 0 1px 0 rgba(200, 210, 230, 0.1), 0 0 0 3px rgba(100, 155, 255, 0.22), 0 10px 28px rgba(2, 6, 18, 0.5);
        }
        .input-rail {
          flex: 0 0 44px;
          display: flex;
          align-items: center;
          justify-content: center;
          background: rgba(6, 14, 34, 0.65);
          border-right: 1px solid rgba(120, 150, 200, 0.25);
          color: #9bb6e8;
        }
        .input-rail :global(svg) {
          flex-shrink: 0;
          color: inherit;
          opacity: 1;
        }
        .input-wrap:focus-within .input-rail {
          color: #c8d9fc;
          background: rgba(12, 28, 58, 0.75);
          border-right-color: rgba(150, 185, 240, 0.35);
        }
        .input {
          flex: 1 1 auto;
          min-width: 0;
          height: auto;
          min-height: 42px;
          border: none;
          background: transparent;
          color: #f8fafc;
          padding: 0 12px;
          outline: none;
          font-size: 14px;
          font-weight: 500;
        }
        .input::placeholder { color: #8b9db8; font-weight: 400; }
        .input-suffix {
          flex-shrink: 0;
          display: flex;
          align-items: center;
          padding: 0 10px 0 4px;
        }
        .toggle {
          width: 32px;
          height: 32px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          color: #b8ccef;
          background: rgba(25, 42, 72, 0.75);
          border: 1px solid rgba(120, 155, 210, 0.4);
          border-radius: 8px;
          cursor: pointer;
          padding: 0;
          transition: background 0.2s ease, border-color 0.2s ease, color 0.2s ease;
        }
        .toggle:hover { color: #f1f5ff; background: rgba(40, 65, 110, 0.85); border-color: rgba(160, 195, 255, 0.55); }
        .strength-wrap {
          margin-top: 5px;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .strength-track {
          flex: 1 1 auto;
          min-width: 0;
          height: 5px;
          border-radius: 9999px;
          background: rgba(80, 100, 130, 0.45);
          overflow: hidden;
        }
        .strength-fill { height: 5px; border-radius: 9999px; transition: width 0.25s ease; }
        .bg-red-500 { background: #f87171; }
        .bg-orange-500 { background: #fb923c; }
        .bg-green-500 { background: #4ade80; }
        .strength-label { margin: 0; color: #b6c5df; font-size: 11px; font-weight: 500; white-space: nowrap; flex-shrink: 0; }
        .field-error { margin-top: 4px; color: #fecaca; font-size: 12px; }
        .error-banner { border: 1px solid rgba(248, 113, 113, 0.55); border-radius: 8px; padding: 10px 12px; background: rgba(185, 28, 28, 0.16); color: #fecaca; font-size: 13px; }
        .notice {
          margin-top: 2px;
          border: 1px solid rgba(100, 140, 200, 0.35);
          border-radius: 8px;
          background: rgba(12, 28, 58, 0.65);
          color: #c9d6ee;
          font-size: 11px;
          line-height: 1.35;
          padding: 7px 10px;
          display: flex;
          gap: 8px;
          align-items: flex-start;
        }
        .notice :global(svg) { flex-shrink: 0; margin-top: 1px; color: #8eb8ff; width: 13px; height: 13px; }
        .action-row { display: flex; align-items: stretch; justify-content: space-between; gap: 10px; margin-top: 4px; flex-wrap: wrap; }
        :global(.signup-signin-btn) { flex: 1 1 140px; min-height: 40px; min-width: 0; border-radius: 9px !important; border-width: 1px !important; border-color: rgba(140, 175, 235, 0.55) !important; background: rgba(19, 35, 61, 0.92) !important; color: #e8f0ff !important; font-weight: 600 !important; font-size: 13px !important; text-decoration: none !important; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06); }
        :global(.signup-signin-btn:hover) { background: rgba(28, 48, 82, 0.98) !important; border-color: rgba(170, 200, 255, 0.65) !important; color: #ffffff !important; }
        :global(.submit-btn) { min-height: 40px; min-width: 160px; flex: 1 1 160px; border-radius: 9px !important; background: linear-gradient(90deg, #93b5ff, #8eabf3) !important; color: #05112b !important; border: none !important; font-weight: 600 !important; padding: 0 18px !important; font-size: 13px !important; }
        :global(.submit-btn:hover:not(:disabled)) { background: linear-gradient(90deg, #a4c0ff, #9ab5f6) !important; }
        .submit-inner { display: inline-flex; align-items: center; gap: 8px; }
        .spin { animation: spin 1s linear infinite; }
        @media (max-width: 480px) {
          .step-cluster { font-size: 9px; letter-spacing: 0.05em; gap: 5px; }
          .step-dot { width: 22px; height: 22px; font-size: 10px; }
          .step-line { max-width: 28px; min-width: 6px; }
        }
        @media (max-width: 560px) {
          :global(.signup-card .ui-card-header) { padding: 16px 18px 0; }
          :global(.signup-card .ui-card-content) { padding: 14px 18px 16px; }
          .action-row { flex-direction: column; align-items: stretch; }
          :global(.submit-btn), :global(.signup-signin-btn) { width: 100%; flex-basis: auto; }
        }
        @media (max-height: 820px) {
          .signup-page { padding: 8px 14px; justify-content: center; align-items: center; }
          .signup-wrap { gap: 8px; }
          :global(.signup-card .ui-card-header) { padding: 12px 18px 0; }
          :global(.signup-card .ui-card-content) { padding: 10px 18px 12px; gap: 6px; }
          .form { gap: 7px; }
          :global(.signup-card-head .ui-card-title) { font-size: clamp(1.2rem, 3vw, 1.45rem); }
        }
        @keyframes spin { from { transform: rotate(0); } to { transform: rotate(360deg); } }
      `}</style>
    </main>
  );
}
