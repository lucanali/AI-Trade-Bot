"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { Check, Eye, EyeOff, Loader2, Lock, Mail, Shield, Sparkles, User, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { Button } from "../../components/ui/button";
import { useAuth } from "../../lib/context/AuthContext";
import { apiCall } from "../../lib/api";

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
        <header className="hero">
          <h1>TradeBot AI</h1>
          <p>Securely connect your exchange and communication channels to deploy automated strategies.</p>
        </header>
        <div className="steps">
          {["Account", "Exchange", "Alerts", "Verify"].map((step, index) => {
            const isActive = index === 0;
            return (
              <div key={step} className="step-item">
                <span className={`step-dot ${isActive ? "is-active" : ""}`}>
                  {isActive ? <Check size={12} /> : index + 1}
                </span>
                <span className="step-label">{step}</span>
                {index !== 3 ? <span className="step-line" /> : null}
              </div>
            );
          })}
        </div>
        <div className="panel-layout">
          <Card className="signup-card">
            <CardHeader>
              <div className="logo">
                <Zap size={16} color="#9db7ff" />
                <span>Create Account</span>
              </div>
              <div className="heading">
                <CardTitle>Start your onboarding</CardTitle>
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
                    <User size={15} className="input-icon" />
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
                    <Mail size={15} className="input-icon" />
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
                    <Lock size={15} className="input-icon" />
                    <input
                      type={showPassword ? "text" : "password"}
                      className="input"
                      placeholder="Min 8 characters"
                      value={form.password}
                      onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                    />
                    <button type="button" className="toggle" onClick={() => setShowPassword((prev) => !prev)}>
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  <div className="strength-wrap">
                    <div className="strength-track">
                      <div className={`strength-fill ${passwordStrength.color}`} style={{ width: passwordStrength.width }} />
                    </div>
                    <p className="strength-label">Strength: {passwordStrength.label}</p>
                  </div>
                  {errors.password ? <p className="field-error">{errors.password}</p> : null}
                </div>
                <div className="field">
                  <label>Confirm password</label>
                  <div className="input-wrap">
                    <Lock size={15} className="input-icon" />
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      className="input"
                      value={form.confirmPassword}
                      onChange={(e) => setForm((prev) => ({ ...prev, confirmPassword: e.target.value }))}
                    />
                    <button type="button" className="toggle" onClick={() => setShowConfirmPassword((prev) => !prev)}>
                      {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  {form.confirmPassword && form.password !== form.confirmPassword ? (
                    <p className="field-error">Passwords do not match.</p>
                  ) : null}
                  {errors.confirmPassword ? <p className="field-error">{errors.confirmPassword}</p> : null}
                </div>
                <div className="notice">
                  <Shield size={14} />
                  We only require account access to keep your portfolio secure.
                </div>
                <div className="action-row">
                  <Link href="/login" className="skip-link">
                    Sign in
                  </Link>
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
          <aside className="status-card">
            <p className="status-title">Connection Status</p>
            <div className="status-row">
              <span>Account</span>
              <span className="status-pill online">In progress</span>
            </div>
            <div className="status-row">
              <span>Binance Testnet</span>
              <span className="status-pill offline">Offline</span>
            </div>
            <div className="status-row">
              <span>Slack Alerts</span>
              <span className="status-pill pending">Pending</span>
            </div>
          </aside>
        </div>
      </div>
      <style jsx>{`
        .signup-page { min-height: calc(100vh - 84px); background: #060c1a; display: flex; align-items: center; justify-content: center; padding: 32px 20px; position: relative; overflow: hidden; }
        .signup-overlay { position: absolute; inset: 0; background: radial-gradient(circle at top, rgba(34,75,154,0.22) 0%, rgba(6,12,26,0.96) 56%, rgba(6,12,26,1) 100%); pointer-events: none; }
        .signup-grid { position: absolute; inset: 0; background-image: linear-gradient(to right, rgba(148,163,184,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.07) 1px, transparent 1px); background-size: 56px 56px; opacity: .15; }
        .signup-wrap { position: relative; z-index: 1; width: min(980px, 100%); display: flex; flex-direction: column; align-items: center; gap: 22px; }
        .hero h1 { margin: 0; color: #dbeafe; font-size: 46px; font-weight: 700; letter-spacing: -0.04em; text-align: center; }
        .hero p { margin: 12px 0 0; color: #94a3b8; font-size: 15px; text-align: center; max-width: 620px; }
        .steps { width: min(680px, 100%); display: flex; align-items: center; justify-content: center; margin-top: 4px; }
        .step-item { display: flex; align-items: center; color: #8b9fbd; font-size: 12px; text-transform: uppercase; letter-spacing: .08em; }
        .step-dot { width: 24px; height: 24px; border-radius: 999px; border: 1px solid #31445f; background: #16253f; color: #8ea7cb; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 600; }
        .step-dot.is-active { background: linear-gradient(135deg, #9db7ff, #6f8ccf); color: #05112b; border-color: transparent; }
        .step-label { margin: 0 12px 0 8px; }
        .step-line { width: 86px; height: 1px; background: #2a3a53; margin-right: 10px; }
        .panel-layout { width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) 260px; gap: 16px; align-items: stretch; }
        .signup-card { border-radius: 12px; border: 1px solid #22314b; background: rgba(10, 19, 38, 0.9); backdrop-filter: blur(4px); }
        :global(.signup-card .ui-card-header) { padding: 28px 30px 0; }
        :global(.signup-card .ui-card-content) { padding: 24px 30px 28px; display: flex; flex-direction: column; gap: 12px; }
        .logo { display: flex; align-items: center; gap: 8px; color: #dbeafe; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; font-size: 12px; }
        .heading { margin-top: 10px; }
        :global(.heading .ui-card-title) { color: #eef2ff; font-size: 31px; font-weight: 600; line-height: 1.15; }
        :global(.heading .ui-card-description) { color: #94a3b8; font-size: 14px; margin-top: 6px; }
        .divider { margin-top: 16px; height: 1px; background: #22314b; }
        .form { display: flex; flex-direction: column; gap: 12px; }
        .field label { display: block; color: #cbd5e1; font-size: 13px; margin-bottom: 6px; }
        .input-wrap {
          position: relative;
          display: flex;
          align-items: center;
          border-radius: 10px;
          border: 1px solid #243651;
          background: linear-gradient(180deg, #030a1a 0%, #020817 100%);
          box-shadow: inset 0 1px 0 rgba(148, 163, 184, 0.08), 0 10px 24px rgba(2, 6, 18, 0.36);
          transition: border-color .2s ease, box-shadow .2s ease, transform .2s ease;
        }
        .input-wrap:hover { border-color: #334d73; }
        .input-wrap:focus-within {
          border-color: #8dafff;
          box-shadow: inset 0 1px 0 rgba(148, 163, 184, 0.16), 0 0 0 3px rgba(141,175,255,.20), 0 12px 30px rgba(2, 6, 18, 0.45);
          transform: translateY(-1px);
        }
        .input-icon { position: absolute; left: 14px; top: 50%; transform: translateY(-50%); color: #7d94b8; pointer-events: none; transition: color .2s ease; }
        .input-wrap:focus-within .input-icon { color: #a6bcdf; }
        .input {
          width: 100%;
          height: 46px;
          border-radius: 10px;
          border: none;
          background: transparent;
          color: #e2e8f0;
          padding: 0 56px 0 44px;
          outline: none;
          font-size: 15px;
          font-weight: 500;
        }
        .input::placeholder { color: #637895; font-weight: 400; }
        .toggle {
          position: absolute;
          right: 16px;
          top: 0;
          bottom: 0;
          margin: auto 0;
          width: 28px;
          height: 28px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          color: #7f95b8;
          background: rgba(15, 28, 53, 0.6);
          border: 1px solid rgba(66, 94, 135, 0.4);
          border-radius: 999px;
          cursor: pointer;
          padding: 0;
          transition: all .2s ease;
        }
        .toggle:hover { color: #c1d2ee; background: rgba(30, 52, 87, 0.72); border-color: rgba(105, 140, 190, 0.5); }
        .strength-wrap { margin-top: 6px; }
        .strength-track { height: 6px; border-radius: 9999px; background: #364964; overflow: hidden; }
        .strength-fill { height: 6px; border-radius: 9999px; transition: width .25s ease; }
        .bg-red-500 { background: #ef4444; }
        .bg-orange-500 { background: #f97316; }
        .bg-green-500 { background: #22c55e; }
        .strength-label { margin-top: 4px; color: #90a4c5; font-size: 11px; }
        .field-error { margin-top: 4px; color: #fca5a5; font-size: 12px; }
        .error-banner { border: 1px solid rgba(239,68,68,.5); border-radius: 2px; padding: 10px 12px; background: rgba(239,68,68,.12); color: #fca5a5; font-size: 13px; }
        .notice { margin-top: 4px; border: 1px solid #2a3f60; border-radius: 2px; background: #122540; color: #a8b8d6; font-size: 12px; padding: 10px 12px; display: flex; gap: 8px; align-items: center; }
        .action-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 6px; }
        .skip-link { height: 40px; min-width: 130px; border: 1px solid #314963; border-radius: 2px; color: #bfd0f0; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; font-size: 13px; background: #13233d; }
        .skip-link:hover { background: #1a2f50; }
        :global(.submit-btn) { height: 40px; min-width: 180px; border-radius: 2px; background: linear-gradient(90deg, #93b5ff, #8eabf3); color: #05112b; border: none; padding: 0 18px; }
        :global(.submit-btn:hover) { background: linear-gradient(90deg, #a4c0ff, #9ab5f6); }
        .submit-inner { display: inline-flex; align-items: center; gap: 8px; }
        .spin { animation: spin 1s linear infinite; }
        .status-card { border: 1px solid #22314b; border-radius: 12px; background: rgba(8, 17, 35, 0.85); padding: 16px; }
        .status-title { margin: 0 0 12px; color: #e2e8f0; text-transform: uppercase; letter-spacing: .12em; font-size: 11px; border-bottom: 1px solid #243651; padding-bottom: 10px; }
        .status-row { display: flex; align-items: center; justify-content: space-between; color: #c5d2eb; font-size: 13px; padding: 12px 0; border-bottom: 1px solid #1e2e48; }
        .status-row:last-child { border-bottom: none; }
        .status-pill { font-size: 11px; text-transform: uppercase; letter-spacing: .08em; }
        .online { color: #22c55e; }
        .pending { color: #fbbf24; }
        .offline { color: #94a3b8; }
        @media (max-width: 900px) {
          .panel-layout { grid-template-columns: 1fr; }
          .status-card { max-width: 560px; width: 100%; }
        }
        @media (max-width: 760px) {
          .hero h1 { font-size: 36px; }
          .steps { overflow-x: auto; justify-content: flex-start; padding-bottom: 4px; }
        }
        @media (max-width: 560px) {
          :global(.signup-card .ui-card-header) { padding: 24px 20px 0; }
          :global(.signup-card .ui-card-content) { padding: 20px; }
          .action-row { flex-direction: column; align-items: stretch; }
          :global(.submit-btn), .skip-link { width: 100%; }
        }
        @keyframes spin { from { transform: rotate(0); } to { transform: rotate(360deg); } }
      `}</style>
    </main>
  );
}
