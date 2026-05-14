"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { ArrowRight, Check, Eye, EyeOff, Loader2, Lock, Mail, Shield, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { Button } from "../../components/ui/button";
import { useAuth } from "../../lib/context/AuthContext";
import { apiCall } from "../../lib/api";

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
        <header className="hero">
          <h1>TradeBot AI</h1>
          <p>Securely connect your account and continue deploying automated strategies.</p>
        </header>
        <div className="steps">
          <div className="step-item">
            <span className="step-dot is-active">
              <Check size={11} />
            </span>
            <span className="step-label">Account</span>
          </div>
        </div>
        <div className="panel-layout">
          <Card className="auth-card">
            <CardHeader>
              <div className="auth-logo">
                <Zap size={16} color="#9db7ff" />
                <span>Sign In</span>
              </div>
              <div className="auth-heading">
                <CardTitle>Access your account</CardTitle>
                <CardDescription>Use your credentials to continue to your dashboard.</CardDescription>
              </div>
              <div className="auth-divider" />
            </CardHeader>
            <CardContent>
              <form onSubmit={onSubmit} className="auth-form">
                <div className="field">
                  <label>Email address</label>
                  <div className="input-wrap">
                    <Mail size={15} className="input-icon" />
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
                    <Lock size={15} className="input-icon" />
                    <input
                      type={showPassword ? "text" : "password"}
                      placeholder="Enter your password"
                      className="input"
                      value={form.password}
                      onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                    />
                    <button type="button" className="toggle" onClick={() => setShowPassword((prev) => !prev)}>
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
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
                  <Link href="/signup" className="skip-link">
                    Create account
                  </Link>
                  <Button type="submit" className="submit-btn" disabled={loading}>
                    <span className="submit-inner">
                      Continue
                      {loading ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
                    </span>
                  </Button>
                </div>
              </form>
              {error ? <div className="error-banner">{error}</div> : null}
            </CardContent>
          </Card>
          <aside className="status-card">
            <p className="status-title">Connection Status</p>
            <div className="status-row">
              <span>Account Login</span>
              <span className="status-pill online">Online</span>
            </div>
          </aside>
        </div>
      </div>
      <style jsx>{`
        .auth-page { min-height: calc(100vh - 84px); background: #060c1a; display: flex; align-items: center; justify-content: center; padding: 32px 20px; position: relative; overflow: hidden; }
        .auth-overlay { position: absolute; inset: 0; background: radial-gradient(circle at top, rgba(34,75,154,0.22) 0%, rgba(6,12,26,0.96) 56%, rgba(6,12,26,1) 100%); }
        .auth-grid { position: absolute; inset: 0; background-image: linear-gradient(to right, rgba(148,163,184,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.07) 1px, transparent 1px); background-size: 56px 56px; opacity: .15; }
        .auth-wrap { position: relative; width: min(980px, 100%); display: flex; flex-direction: column; align-items: center; gap: 22px; z-index: 1; }
        .hero h1 { margin: 0; color: #dbeafe; font-size: 46px; font-weight: 700; letter-spacing: -0.04em; text-align: center; }
        .hero p { margin: 12px 0 0; color: #94a3b8; font-size: 15px; text-align: center; max-width: 620px; }
        .steps { width: min(680px, 100%); display: flex; align-items: center; justify-content: center; margin-top: 4px; }
        .step-item { display: flex; align-items: center; color: #8b9fbd; font-size: 12px; text-transform: uppercase; letter-spacing: .08em; }
        .step-dot { width: 24px; height: 24px; border-radius: 999px; border: 1px solid #31445f; background: #16253f; color: #8ea7cb; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 600; }
        .step-dot.is-active { background: linear-gradient(135deg, #9db7ff, #6f8ccf); color: #05112b; border-color: transparent; }
        .step-label { margin: 0 0 0 8px; }
        .panel-layout { width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) 260px; gap: 16px; align-items: stretch; }
        .auth-card { border-radius: 12px; border: 1px solid #22314b; background: rgba(10, 19, 38, 0.9); backdrop-filter: blur(4px); }
        :global(.auth-card .ui-card-header) { padding: 28px 30px 0; }
        :global(.auth-card .ui-card-content) { padding: 24px 30px 28px; }
        .auth-logo { display: flex; align-items: center; gap: 8px; color: #dbeafe; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; font-size: 12px; }
        .auth-heading { margin-top: 10px; }
        :global(.auth-heading .ui-card-title) { color: #eef2ff; font-size: 31px; font-weight: 600; line-height: 1.15; }
        :global(.auth-heading .ui-card-description) { color: #94a3b8; font-size: 14px; margin-top: 6px; }
        .auth-divider { margin-top: 16px; height: 1px; background: #22314b; }
        .auth-form { display: flex; flex-direction: column; gap: 14px; }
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
        .forgot { text-align: right; margin-top: 8px; font-size: 12px; }
        .forgot a { color: #90a8cf; text-decoration: none; }
        .forgot a:hover { color: #c1d3f2; }
        .notice { margin-top: 4px; border: 1px solid #2a3f60; border-radius: 2px; background: #122540; color: #a8b8d6; font-size: 12px; padding: 10px 12px; display: flex; gap: 8px; align-items: center; }
        .action-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 6px; }
        .skip-link { height: 40px; min-width: 130px; border: 1px solid #314963; border-radius: 2px; color: #bfd0f0; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; font-size: 13px; background: #13233d; }
        .skip-link:hover { background: #1a2f50; }
        :global(.submit-btn) { height: 40px; min-width: 180px; border-radius: 2px; background: linear-gradient(90deg, #93b5ff, #8eabf3); color: #05112b; border: none; padding: 0 18px; }
        :global(.submit-btn:hover) { background: linear-gradient(90deg, #a4c0ff, #9ab5f6); }
        .submit-inner { display: inline-flex; align-items: center; gap: 8px; }
        .error-banner { margin-top: 14px; border: 1px solid rgba(239,68,68,.5); border-radius: 2px; padding: 10px 12px; background: rgba(239,68,68,.12); color: #fca5a5; font-size: 13px; }
        .status-card { border: 1px solid #22314b; border-radius: 12px; background: rgba(8, 17, 35, 0.85); padding: 16px; }
        .status-title { margin: 0 0 12px; color: #e2e8f0; text-transform: uppercase; letter-spacing: .12em; font-size: 11px; border-bottom: 1px solid #243651; padding-bottom: 10px; }
        .status-row { display: flex; align-items: center; justify-content: space-between; color: #c5d2eb; font-size: 13px; padding: 12px 0; border-bottom: 1px solid #1e2e48; }
        .status-row:last-child { border-bottom: none; }
        .status-pill { font-size: 11px; text-transform: uppercase; letter-spacing: .08em; }
        .online { color: #22c55e; }
        @media (max-width: 900px) {
          .panel-layout { grid-template-columns: 1fr; }
          .status-card { max-width: 560px; width: 100%; }
        }
        @media (max-width: 760px) {
          .hero h1 { font-size: 36px; }
          .steps { overflow-x: auto; justify-content: flex-start; padding-bottom: 4px; }
        }
        @media (max-width: 560px) {
          :global(.auth-card .ui-card-header) { padding: 24px 20px 0; }
          :global(.auth-card .ui-card-content) { padding: 20px; }
          .action-row { flex-direction: column; align-items: stretch; }
          :global(.submit-btn), .skip-link { width: 100%; }
        }
      `}</style>
    </main>
  );
}
