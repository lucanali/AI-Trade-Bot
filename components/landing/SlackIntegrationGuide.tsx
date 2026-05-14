import { Bell, Inbox, Link2, MessageSquareText, ShieldCheck, UserRound } from "lucide-react";

const flowCards = [
  {
    title: "Bot posts to you",
    description:
      "When the scanner or portfolio flow finds an opportunity, the TradeBot Slack app sends a structured message with reasoning, size, and action buttons.",
    icon: MessageSquareText
  },
  {
    title: "You approve in Slack",
    description:
      "Buttons such as Yes Execute or Skip send a signed request to TradeBot. The server checks Slack’s signature, matches the recommendation to your account, then executes or skips.",
    icon: ShieldCheck
  },
  {
    title: "Messages stay in sync",
    description:
      "After you act, the same Slack thread can be updated so you always see the latest state of that recommendation.",
    icon: Bell
  }
];

const youProvideCards = [
  {
    title: "Slack Channel ID (DM)",
    description:
      "The direct-message channel between you and the TradeBot AI bot. It starts with D. Open the DM, use View conversation details, and copy the Channel ID from the bottom of the panel.",
    icon: Link2
  },
  {
    title: "Your Slack Member ID",
    description:
      "Your personal Slack user id, starting with U. From your avatar: Profile → More actions → Copy member ID. TradeBot uses this with the channel id for routing and verification.",
    icon: UserRound
  },
  {
    title: "A conversation with the bot",
    description:
      "Search for TradeBot AI in your Slack workspace and start a DM before saving ids. The bot must be installed in the workspace and able to message you.",
    icon: Inbox
  }
];

export function SlackIntegrationGuide() {
  return (
    <section className="landing-section slack-guide-section" aria-labelledby="slack-guide-heading">
      <div className="landing-container">
        <h2 id="slack-guide-heading" className="landing-section-title">
          How Slack connects
        </h2>
        <p className="slack-guide-lead">
          Slack is optional: you can review trades only in the dashboard. When Slack is configured, recommendations and approvals can happen where you already work, with the same safety checks.
        </p>

        <div className="landing-feature-grid" style={{ marginTop: "2.5rem" }}>
          {flowCards.map((item) => (
            <article key={item.title} className="landing-feature-card">
              <item.icon size={20} aria-hidden />
              <h3>{item.title}</h3>
              <p>{item.description}</p>
            </article>
          ))}
        </div>

        <h2 className="landing-section-title" style={{ marginTop: "clamp(3rem, 6vw, 5rem)" }}>
          What you provide
        </h2>
        <p className="slack-guide-lead">
          Nothing secret from Slack itself is stored in the browser—only ids that point at your DM. You can enter them during onboarding or later from dashboard Slack / notification settings.
        </p>

        <div className="landing-feature-grid" style={{ marginTop: "2.5rem" }}>
          {youProvideCards.map((item) => (
            <article key={item.title} className="landing-feature-card">
              <item.icon size={20} aria-hidden />
              <h3>{item.title}</h3>
              <p>{item.description}</p>
            </article>
          ))}
        </div>

        <div className="slack-guide-panel" style={{ marginTop: "2.75rem" }}>
          <h3>Quick setup checklist</h3>
          <ol>
            <li>Open Slack, search for TradeBot AI, and start a direct message with the bot.</li>
            <li>
              Right-click the TradeBot AI conversation → View conversation details → scroll to the bottom and copy the Channel ID (starts with <strong>D</strong>).
            </li>
            <li>
              Click your profile picture → Profile → More actions → Copy member ID (starts with <strong>U</strong>).
            </li>
            <li>Paste both values into TradeBot onboarding or your dashboard Slack settings and save.</li>
          </ol>
        </div>
      </div>
    </section>
  );
}
