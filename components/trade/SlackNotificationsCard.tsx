"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, Hash, Loader2, User } from "lucide-react";
import { apiCall } from "../../lib/api";

type SlackStatusResponse = {
  id?: string;
  slackUserId?: string | null;
  slackChannelId?: string | null;
  isSlackConfigured?: boolean;
  error?: string;
};

type Props = {
  logout: () => void;
};

function maskChannelId(id: string | null | undefined): string {
  if (!id || id.length < 6) return "—";
  return `${id.slice(0, 6)}…`;
}

export function SlackNotificationsCard({ logout }: Props) {
  const [loading, setLoading] = useState(true);
  const [isConfigured, setIsConfigured] = useState(false);
  const [slackChannelId, setSlackChannelId] = useState<string | null>(null);
  const [slackUserId, setSlackUserId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [channelInput, setChannelInput] = useState("");
  const [userInput, setUserInput] = useState("");
  const [channelError, setChannelError] = useState("");
  const [userError, setUserError] = useState("");
  const [bannerError, setBannerError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiCall("/api/user/slack", { logout });
      const data = (await res.json()) as SlackStatusResponse;
      if (!res.ok) {
        throw new Error(data.error ?? "Could not load Slack settings.");
      }
      setIsConfigured(Boolean(data.isSlackConfigured));
      setSlackChannelId(data.slackChannelId ?? null);
      setSlackUserId(data.slackUserId ?? null);
      setChannelInput(data.slackChannelId ?? "");
      setUserInput(data.slackUserId ?? "");
    } catch {
      setIsConfigured(false);
    } finally {
      setLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    void load();
  }, [load]);

  const validateBoth = (): boolean => {
    setChannelError("");
    setUserError("");
    let ok = true;
    const c = channelInput.trim();
    const u = userInput.trim();
    if (!c.startsWith("D") || c.length < 8) {
      setChannelError("Channel ID must start with D and be at least 8 characters.");
      ok = false;
    }
    if (!u.startsWith("U") || u.length < 8) {
      setUserError("Member ID must start with U and be at least 8 characters.");
      ok = false;
    }
    return ok;
  };

  const submit = async () => {
    setBannerError("");
    if (!validateBoth()) return;
    setSaving(true);
    try {
      const res = await apiCall("/api/user/slack", {
        method: "POST",
        body: { slackChannelId: channelInput.trim(), slackUserId: userInput.trim() },
        logout
      });
      const data = (await res.json()) as {
        success?: boolean;
        slackChannelId?: string | null;
        slackUserId?: string | null;
        error?: string;
      };
      if (!res.ok) {
        setBannerError(data.error ?? "Could not save Slack settings.");
        return;
      }
      setSlackChannelId(data.slackChannelId ?? null);
      setSlackUserId(data.slackUserId ?? null);
      const ch = String(data.slackChannelId ?? "").trim();
      const mem = String(data.slackUserId ?? "").trim();
      setIsConfigured(ch.length > 0 && mem.length > 0);
      setFormOpen(false);
      void load();
    } catch {
      setBannerError("Could not save Slack settings.");
    } finally {
      setSaving(false);
    }
  };

  const formFields = (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 10 }}>
      <div style={{ borderRadius: 8, padding: 12, background: "#27272a", border: "1px solid #3f3f46", fontSize: 11, color: "#a1a1aa", lineHeight: 1.55 }}>
        <p style={{ margin: "0 0 8px", fontWeight: 600, color: "#fafafa" }}>How to get IDs</p>
        <ol style={{ margin: 0, paddingLeft: 18 }}>
          <li>Open Slack, search TradeBot AI, start a DM.</li>
          <li>Right-click the conversation → View conversation details → copy Channel ID (starts with D).</li>
          <li>Profile menu → Profile → ⋯ More → Copy member ID (starts with U).</li>
        </ol>
      </div>
      {bannerError ? (
        <p style={{ margin: 0, fontSize: 12, color: "#f87171" }}>{bannerError}</p>
      ) : null}
      <div>
        <label className="pro-section-label" style={{ marginBottom: 6, display: "block" }}>Slack Channel ID</label>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 10px", height: 36, borderRadius: 6, border: "1px solid rgba(255,255,255,0.1)", background: "rgba(11,14,22,0.8)" }}>
          <Hash size={14} color="#71717a" />
          <input
            style={{ flex: 1, border: "none", background: "transparent", color: "inherit", fontSize: 13, outline: "none" }}
            placeholder="D0B219JE2DD"
            value={channelInput}
            onChange={(e) => setChannelInput(e.target.value)}
          />
        </div>
        <p style={{ margin: "4px 0 0", fontSize: 10, color: "#71717a" }}>The DM channel between you and TradeBot AI. Starts with D.</p>
        {channelError ? <p style={{ margin: "6px 0 0", fontSize: 11, color: "#f87171" }}>{channelError}</p> : null}
      </div>
      <div>
        <label className="pro-section-label" style={{ marginBottom: 6, display: "block" }}>Your Slack Member ID</label>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 10px", height: 36, borderRadius: 6, border: "1px solid rgba(255,255,255,0.1)", background: "rgba(11,14,22,0.8)" }}>
          <User size={14} color="#71717a" />
          <input
            style={{ flex: 1, border: "none", background: "transparent", color: "inherit", fontSize: 13, outline: "none" }}
            placeholder="U0123456789"
            value={userInput}
            onChange={(e) => setUserInput(e.target.value)}
          />
        </div>
        <p style={{ margin: "4px 0 0", fontSize: 10, color: "#71717a" }}>Your Slack user ID. Starts with U.</p>
        {userError ? <p style={{ margin: "6px 0 0", fontSize: 11, color: "#f87171" }}>{userError}</p> : null}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button
          type="button"
          disabled={saving}
          style={{ flex: 1, minWidth: 120, height: 34, borderRadius: 6, border: "none", background: "var(--accent-blue-on)", color: "#001a41", fontWeight: 700, fontSize: 12, cursor: saving ? "not-allowed" : "pointer", opacity: saving ? 0.6 : 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8 }}
          onClick={() => void submit()}
        >
          {saving ? <Loader2 size={14} className="spin" /> : null}
          Save
        </button>
        <button type="button" style={{ padding: "0 12px", height: 34, borderRadius: 6, border: "1px solid rgba(255,255,255,0.12)", background: "transparent", color: "var(--text-muted)", fontSize: 12, cursor: "pointer" }} onClick={() => { setFormOpen(false); setBannerError(""); void load(); }}>
          Cancel
        </button>
      </div>
    </div>
  );

  return (
    <div className="trade-v2-card pro-card" style={{ padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <Bell size={14} style={{ color: "var(--accent-yellow-on)" }} />
        <span className="pro-section-label">Slack Notifications</span>
      </div>

      {loading ? (
        <div className="pro-stack">
          <div className="pro-skeleton-line" />
          <div className="pro-skeleton-line" style={{ width: "70%" }} />
        </div>
      ) : formOpen ? (
        formFields
      ) : isConfigured ? (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <div>
            <span style={{ display: "inline-block", fontSize: 10, fontWeight: 700, letterSpacing: "0.06em", padding: "2px 8px", borderRadius: 4, background: "rgba(78,222,163,0.12)", color: "var(--accent-green-on)", border: "1px solid rgba(78,222,163,0.25)" }}>CONNECTED</span>
            <p style={{ margin: "8px 0 0", fontSize: 13, color: "var(--text-primary)" }}>Notifications active</p>
            <p style={{ margin: "4px 0 0", fontSize: 11, color: "var(--text-muted)" }}>Channel {maskChannelId(slackChannelId)}</p>
            <p style={{ margin: "4px 0 0", fontSize: 11, color: "var(--text-muted)" }}>Member {maskChannelId(slackUserId)}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setFormOpen(true);
              setChannelInput(slackChannelId ?? "");
              setUserInput(slackUserId ?? "");
              setBannerError("");
              setChannelError("");
              setUserError("");
            }}
            style={{ padding: "6px 12px", borderRadius: 6, border: "1px solid rgba(255,255,255,0.12)", background: "transparent", color: "var(--text-secondary)", fontSize: 12, cursor: "pointer" }}
          >
            Edit
          </button>
        </div>
      ) : (
        <>
          <span style={{ display: "inline-block", fontSize: 10, fontWeight: 700, letterSpacing: "0.06em", padding: "2px 8px", borderRadius: 4, background: "rgba(255,185,95,0.12)", color: "var(--accent-yellow-on)", border: "1px solid rgba(255,185,95,0.25)" }}>NOT CONFIGURED</span>
          <p style={{ margin: "8px 0 0", fontSize: 13, color: "var(--text-primary)" }}>Slack not configured</p>
          <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--text-muted)", lineHeight: 1.45 }}>
            You will not receive trade alerts without Slack configured.
          </p>
          <button
            type="button"
            onClick={() => {
              setFormOpen(true);
              setChannelInput(slackChannelId ?? "");
              setUserInput(slackUserId ?? "");
              setBannerError("");
            }}
            style={{ marginTop: 12, width: "100%", height: 34, borderRadius: 6, border: "none", background: "rgba(255,185,95,0.15)", color: "var(--accent-yellow-on)", fontWeight: 700, fontSize: 12, cursor: "pointer" }}
          >
            Configure Now
          </button>
        </>
      )}
    </div>
  );
}
