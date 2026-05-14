"use client";

import Link from "next/link";
import { FormEvent, Fragment, useState } from "react";
import { ArrowRight, Check, Eye, EyeOff, Loader2, Lock, Mail, Shield, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { Button } from "../../components/ui/button";
import { useAuth } from "../../lib/context/AuthContext";
import { apiCall } from "../../lib/api";

/** Login is two steps: authenticate, then land on the dashboard (or onboarding first if needed). */
const LOGIN_FLOW_STEPS = ["Sign in", "Dashboard"] as const;

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ email: "", password: "" });

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (!form.email.trim() || !form.password) {
      setError("Email and password are required.");
      return;
    }

    setLoading(true);
    try {
      const response = await apiCall("/api/auth/login", {
        method: "POST",
        body: {
          email: form.email.trim(),
          password: form.password,
        },
      });

      const data = (await response.json()) as {
        message?: string;
        token?: string;
        user?: { id: string; name: string; email: string; isOnboarded: boolean };
      };

      if (response.status === 401) {
        setError("invalid email or password.");
        return;
      }

      if (!response.ok || !data.token || !data.user) {
        setError(data.message ?? "Unable to sign in right now.");
        return;
      }

      login(data.token, data.user);
      router.push(data.user.isOnboarded ? "/trade" : "/onboarding");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-overlay" />
      <div className="auth-grid" />
      <div className="auth-wrap">
        <nav className="steps" aria-label="Sign-in progress">
          <div className="steps-inner">
            {LOGIN_FLOW_STEPS.map((label, index) => {
              const isActive = index === 0;
              return (
                <Fragment key={label}>
                  <div className="step-cluster">
                    <span className={`step-dot ${isActive ? "is-active" : ""}`}>
                      {isActive ? <Check size={12} /> : index + 1}
                    </span>
                    <span className="step-label">{label}</span>
                  </div>
                  {index < LOGIN_FLOW_STEPS.length - 1 ? <div className="step-line" aria-hidden /> : null}
                </Fragment>
              );
            })}
          </div>
        </nav>

        <div className="auth-panel">
          <Card className="auth-card">
            <CardHeader>
              <div className="auth-card-head">
                <CardTitle>Access your account</CardTitle>
                <div className="auth-signin-row">
                  <Zap size={16} color="#9db7ff" aria-hidden />
                  <span className="auth-signin-label">Sign in</span>
                </div>
                <CardDescription>Use your credentials to continue to your dashboard.</CardDescription>
              </div>
              <div className="divider" />
            </CardHeader>
            <CardContent>
              <form onSubmit={onSubmit} className="auth-form">
                {error ? <div className="error-banner">{error}</div> : null}
                <div className="field">
                  <label>Email address</label>
                  <div className="input-wrap">
                    <span className="input-rail" aria-hidden>
                      <Mail size={17} strokeWidth={2} />
                    </span>
                    <input
                      type="email"
                      placeholder="you@example.com"
                      className="input"
                      value={form.email}
                      onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="field">
                  <label>Password</label>
                  <div className="input-wrap">
                    <span className="input-rail" aria-hidden>
                      <Lock size={17} strokeWidth={2} />
                    </span>
                    <input
                      type={showPassword ? "text" : "password"}
                      placeholder="Enter your password"
                      className="input"
                      value={form.password}
                      onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                    />
                    <span className="input-suffix">
                      <button
                        type="button"
                        className="toggle"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        onClick={() => setShowPassword((prev) => !prev)}
                      >
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </span>
                  </div>
                  <div className="forgot">
                    <a href="#">Forgot password</a>
                  </div>
                </div>
                <div className="notice">
                  <Shield size={14} />
                  Your API and account data are encrypted end-to-end.
                </div>
                <div className="action-row">
                  <Button variant="outline" type="button" asChild className="auth-secondary-btn">
                    <Link href="/signup">Create account</Link>
                  </Button>
                  <Button type="submit" className="submit-btn" disabled={loading}>
                    <span className="submit-inner">
                      {loading ? <Loader2 size={16} className="spin" /> : <ArrowRight size={16} />}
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
        .auth-page {
          min-height: 100dvh;
          background: #060c1a;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: calc(72px + 32px) 20px 32px;
          position: relative;
          overflow: hidden;
        }
        .auth-overlay {
          position: absolute;
          inset: 0;
          background: radial-gradient(circle at top, rgba(34, 75, 154, 0.22) 0%, rgba(6, 12, 26, 0.96) 56%, rgba(6, 12, 26, 1) 100%);
          pointer-events: none;
        }
        .auth-grid {
          position: absolute;
          inset: 0;
          background-image: linear-gradient(to right, rgba(148, 163, 184, 0.08) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(148, 163, 184, 0.07) 1px, transparent 1px);
          background-size: 56px 56px;
          opacity: 0.15;
        }
        .auth-wrap {
          position: relative;
          z-index: 1;
          width: min(580px, 100%);
          display: flex;
          flex-direction: column;
          align-items: stretch;
          gap: 22px;
          margin: 0 auto;
        }
        .steps {
          width: 100%;
          margin: 0;
          padding: 6px 0 10px;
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
          letter-spacing: 0.07em;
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
        .step-label {
          white-space: nowrap;
          margin: 0;
        }
        .step-line {
          flex: 1 1 14px;
          min-width: 8px;
          max-width: 40px;
          height: 1px;
          background: #2a3a53;
          align-self: center;
          flex-shrink: 1;
        }
        .auth-panel {
          width: 100%;
        }
        .auth-card {
          border-radius: 14px;
          border: 1px solid rgba(142, 171, 243, 0.22);
          background: rgba(10, 19, 38, 0.92);
          backdrop-filter: blur(10px);
          box-shadow: 0 22px 56px rgba(2, 6, 18, 0.55), inset 0 1px 0 rgba(148, 163, 184, 0.1);
        }
        :global(.auth-card .ui-card-header) {
          padding: 28px 30px 0;
        }
        :global(.auth-card .ui-card-content) {
          padding: 24px 30px 28px;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .auth-card-head {
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          width: 100%;
          gap: 0;
        }
        :global(.auth-card-head .ui-card-title) {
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
        .auth-signin-row {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          margin-top: 10px;
          color: #dbeafe;
        }
        .auth-signin-label {
          font-size: 12px;
          font-weight: 600;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          color: #e2e8f0;
        }
        :global(.auth-card-head .ui-card-description) {
          margin: 8px auto 0;
          width: 100%;
          max-width: 36ch;
          text-align: center;
          color: #94a3b8;
          font-size: 13px;
          line-height: 1.45;
          font-weight: 400;
        }
        .divider {
          margin-top: 16px;
          height: 1px;
          background: #22314b;
        }
        .auth-form {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .field label {
          display: block;
          color: #e8ecf4;
          font-size: 13px;
          font-weight: 600;
          margin-bottom: 7px;
          letter-spacing: 0.01em;
        }
        .input-wrap {
          display: flex;
          align-items: stretch;
          min-height: 50px;
          border-radius: 11px;
          border: 1px solid rgba(100, 130, 180, 0.45);
          background: linear-gradient(180deg, rgba(15, 28, 52, 0.98) 0%, rgba(8, 16, 32, 0.99) 100%);
          box-shadow: inset 0 1px 0 rgba(200, 210, 230, 0.06), 0 8px 20px rgba(2, 6, 18, 0.42);
          transition: border-color 0.2s ease, box-shadow 0.2s ease;
          overflow: hidden;
        }
        .input-wrap:hover {
          border-color: rgba(130, 160, 210, 0.55);
        }
        .input-wrap:focus-within {
          border-color: #8eb8ff;
          box-shadow: inset 0 1px 0 rgba(200, 210, 230, 0.1), 0 0 0 3px rgba(100, 155, 255, 0.22), 0 10px 28px rgba(2, 6, 18, 0.5);
        }
        .input-rail {
          flex: 0 0 50px;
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
          min-height: 50px;
          border: none;
          background: transparent;
          color: #f8fafc;
          padding: 0 14px;
          outline: none;
          font-size: 15px;
          font-weight: 500;
        }
        .input::placeholder {
          color: #8b9db8;
          font-weight: 400;
        }
        .input-suffix {
          flex-shrink: 0;
          display: flex;
          align-items: center;
          padding: 0 10px 0 4px;
        }
        .toggle {
          width: 36px;
          height: 36px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          color: #b8ccef;
          background: rgba(25, 42, 72, 0.75);
          border: 1px solid rgba(120, 155, 210, 0.4);
          border-radius: 10px;
          cursor: pointer;
          padding: 0;
          transition: background 0.2s ease, border-color 0.2s ease, color 0.2s ease;
        }
        .toggle:hover {
          color: #f1f5ff;
          background: rgba(40, 65, 110, 0.85);
          border-color: rgba(160, 195, 255, 0.55);
        }
        .forgot {
          text-align: right;
          margin-top: 8px;
          font-size: 12px;
        }
        .forgot a {
          color: #9bb8e8;
          font-weight: 500;
          text-decoration: none;
        }
        .forgot a:hover {
          color: #d4e2ff;
          text-decoration: underline;
        }
        .notice {
          margin-top: 4px;
          border: 1px solid rgba(100, 140, 200, 0.35);
          border-radius: 10px;
          background: rgba(12, 28, 58, 0.65);
          color: #c9d6ee;
          font-size: 12px;
          line-height: 1.45;
          padding: 11px 13px;
          display: flex;
          gap: 10px;
          align-items: flex-start;
        }
        .notice :global(svg) {
          flex-shrink: 0;
          margin-top: 1px;
          color: #8eb8ff;
        }
        .action-row {
          display: flex;
          align-items: stretch;
          justify-content: space-between;
          gap: 12px;
          margin-top: 8px;
          flex-wrap: wrap;
        }
        :global(.auth-secondary-btn) {
          flex: 1 1 140px;
          min-height: 44px;
          min-width: 0;
          border-radius: 10px !important;
          border-width: 1px !important;
          border-color: rgba(140, 175, 235, 0.55) !important;
          background: rgba(19, 35, 61, 0.92) !important;
          color: #e8f0ff !important;
          font-weight: 600 !important;
          font-size: 14px !important;
          text-decoration: none !important;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
        }
        :global(.auth-secondary-btn:hover) {
          background: rgba(28, 48, 82, 0.98) !important;
          border-color: rgba(170, 200, 255, 0.65) !important;
          color: #ffffff !important;
        }
        :global(.submit-btn) {
          min-height: 44px;
          min-width: 180px;
          flex: 1 1 180px;
          border-radius: 10px !important;
          background: linear-gradient(90deg, #93b5ff, #8eabf3) !important;
          color: #05112b !important;
          border: none !important;
          font-weight: 600 !important;
          padding: 0 20px !important;
        }
        :global(.submit-btn:hover:not(:disabled)) {
          background: linear-gradient(90deg, #a4c0ff, #9ab5f6) !important;
        }
        .submit-inner {
          display: inline-flex;
          align-items: center;
          gap: 8px;
        }
        .error-banner {
          border: 1px solid rgba(248, 113, 113, 0.55);
          border-radius: 8px;
          padding: 10px 12px;
          background: rgba(185, 28, 28, 0.16);
          color: #fecaca;
          font-size: 13px;
        }
        .spin {
          animation: spin 1s linear infinite;
        }
        @media (max-width: 480px) {
          .step-cluster {
            font-size: 9px;
            letter-spacing: 0.05em;
          }
          .step-line {
            max-width: 28px;
            min-width: 6px;
          }
        }
        @media (max-width: 560px) {
          :global(.auth-card .ui-card-header) {
            padding: 24px 20px 0;
          }
          :global(.auth-card .ui-card-content) {
            padding: 20px;
          }
          .action-row {
            flex-direction: column;
            align-items: stretch;
          }
          :global(.submit-btn),
          :global(.auth-secondary-btn) {
            width: 100%;
            flex-basis: auto;
          }
        }
        @keyframes spin {
          from {
            transform: rotate(0);
          }
          to {
            transform: rotate(360deg);
          }
        }
      `}</style>
    </main>
  );
}
