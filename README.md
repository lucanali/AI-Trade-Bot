# TradeBot AI

TradeBot AI is an AI powered cryptocurrency trading platform that connects to Binance (both Testnet and Mainnet), analyses live market data with a large language model, and provides intelligent buy and sell recommendations with automated position monitoring and Slack notifications. The default implementation uses Anthropic's Claude Sonnet.

![Next.js](https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=next.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15-336791?style=for-the-badge&logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-6-2D3748?style=for-the-badge&logo=prisma&logoColor=white)
![Anthropic Claude](https://img.shields.io/badge/Anthropic-Claude%20Sonnet-D97757?style=for-the-badge&logo=anthropic&logoColor=white)
![Binance](https://img.shields.io/badge/Binance-F0B90B?style=for-the-badge&logo=binance&logoColor=black)
![Slack](https://img.shields.io/badge/Slack-Interactive-4A154B?style=for-the-badge&logo=slack&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-38BDF8?style=for-the-badge&logo=tailwindcss&logoColor=white)

---

## What It Does

You tell TradeBot AI how much you want to spend and what your trading style is. It pulls live prices from Binance, the day's news from CoinDesk, the Fear and Greed Index, and Google Trends interest, hands all of it to the AI model, and gets back the single best asset to buy right now. Then it places the order on Binance for you. The bot supports both **Binance Testnet** (default, free play money) and **Binance Mainnet** (real funds) — flip between them with a single environment variable (`BINANCE_TESTNET`).

Once you own something, the bot keeps watching it. On a fixed interval it checks the price, recomputes your profit or loss, pulls fresh news, and asks the AI whether you should hold, sell, or rotate into something better. If the price hits your stop loss or profit target, it sells immediately — no waiting around.

Everything routes through Slack. When the AI recommends selling, you get a direct message with the reasoning and two buttons. Tap **Confirm Sell** and it executes; tap **Keep Holding** and nothing happens. Make sure to respond to Slack notifications to complete trades.

There is also a portfolio analysis page that looks at what you actually hold, scores each asset, and surfaces the single best opportunity. Separately, a background scanner walks the liquid markets every few hours and pings you when it finds a high-confidence setup, again with one-tap buttons.

Multiple users can sign up and run their own bot. Each user has their own Binance API keys (encrypted with AES-256-CBC), their own strategy, and their own Slack DM channel.

---

## Quick Start

1. Clone the repo.
   ```bash
   git clone https://github.com/lucanali/AI-Trade-Bot.git && cd Ai-Trade-Bot
   ```
2. Install dependencies.
   ```bash
   npm install
   ```
3. Copy the example env file and fill in the values from the table below.
   ```bash
   cp .env.example .env
   ```
4. Apply the database migrations and generate the Prisma client.
   ```bash
   npx prisma migrate dev && npx prisma generate
   ```
5. Start the dev server.
   ```bash
   npm run dev
   ```
6. Expose your local server so Slack can reach the actions webhook.
   ```bash
   ngrok http 3000
   ```
7. In your Slack app, set the **Interactivity Request URL** to `https://<ngrok-id>.ngrok.io/api/slack/actions`.
8. Open [http://localhost:3000](http://localhost:3000), sign up, and complete onboarding (Binance API keys, strategy, Slack IDs). By default the app validates the keys against Binance Testnet — set `BINANCE_TESTNET="false"` before onboarding to use Mainnet credentials instead.

---

## Docker

```bash
cp .env.example .env   # if you don't have .env yet — add your API keys
docker compose up --build
```

Uses your existing `.env`. Compose sets `DATABASE_URL` to the `db` container automatically. App: [http://localhost:3000](http://localhost:3000).

---

## Environment Variables

### Database

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string used by Prisma. |

### Auth and Encryption

| Variable | Description |
|---|---|
| `JWT_SECRET` | Secret used to sign 7 day bearer tokens. |
| `ENCRYPTION_KEY` | Exactly 32 characters. AES-256-CBC key that encrypts each user's Binance credentials. |

### AI Provider

The current implementation uses Anthropic's Claude Sonnet via `@anthropic-ai/sdk`. To use a different AI model (OpenAI, Gemini, a local model, etc.), update the AI client calls in `services/` accordingly and set the matching API key in your `.env` (for example `OPENAI_API_KEY` in place of `ANTHROPIC_API_KEY`).

| Variable | Description |
|---|---|
| `ANTHROPIC_API_KEY` | API key for the AI provider. Used for every AI call (trade, monitor, portfolio, scanner). |
| `ANTHROPIC_MODEL` | Optional. Model name passed to the SDK for the initial trade recommendation. Defaults to `claude-sonnet-4-6`. |

### Binance

API key and secret are submitted by each user during onboarding and stored encrypted (AES-256-CBC). The only Binance-related env var is the global network switch below.

| Variable | Description |
|---|---|
| `BINANCE_TESTNET` | `"true"` (default) routes all Binance traffic to Testnet. Set to `"false"` to run against **Mainnet** (real funds). Anything other than the literal string `"false"` is treated as testnet for safety. |

### External Data APIs

| Variable | Description |
|---|---|
| `COINDESK_API_KEY` | Optional. Recent crypto news feed included in AI prompts. |
| `SERPAPI_KEY` | Optional. Drives Google Trends data and the AI's `web_search` tool. |

### Slack

| Variable | Description |
|---|---|
| `SLACK_BOT_TOKEN` | Bot token (`xoxb-…`) used to send DMs and update messages. |
| `SLACK_SIGNING_SECRET` | Verifies the HMAC signature on every interactive button callback. |
| `NEXT_PUBLIC_APP_URL` | Optional. Public origin used to embed a dashboard link in Slack messages. |

### Scheduler (optional — sensible defaults)

All interval variables are expressed in **minutes**. You pick minute-based or hour-based scheduling by the number you set — there is no separate "hours" variable.

- **For minute-based intervals** (under an hour), use a value that divides 60 evenly: `5`, `10`, `15`, `20`, or `30`. Example: `15` runs every 15 minutes.
- **For hour-based intervals**, use any multiple of 60: `60` = 1 hour, `120` = 2 hours, `240` = 4 hours, `360` = 6 hours, `720` = 12 hours, `1440` = 24 hours.
- Values that are neither (e.g. `45`, `90`, `100`) produce irregular cron timing — avoid them.

| Variable | Description |
|---|---|
| `MONITORING_INTERVAL_MINUTES` | How often each open position is re-analysed by the AI. Default `10` (every 10 minutes). |
| `NOTIFY_ON_HOLD` | When `true`, every monitor decision (including HOLD) is pushed to Slack. Default `true`. |
| `OPPORTUNITY_SCAN_INTERVAL_MINUTES` | How often the background scanner looks for new opportunities. Default `15` (every 15 minutes). |
| `OPPORTUNITY_SCAN_ENABLED` | Turns the opportunity scanner cron job on or off. Default `true`. |
| `PORTFOLIO_REPORT_INTERVAL_MINUTES` | How often the whole-portfolio auto-report runs. Default `20` (every 20 minutes). |
| `PORTFOLIO_REPORT_AUTO_ENABLED` | Turns the portfolio auto-report cron job on or off. Default `true`. |
| `PENDING_SELL_TIMEOUT_MINUTES` | Auto-sell a position if the user does not respond to an AI SELL recommendation within this many minutes. Default `5`. |

### Copy-paste `.env`

Paste this into your `.env` (or `.env.local`) and replace the placeholders with real values.

```bash
# Database
DATABASE_URL="postgresql://user:password@localhost:5432/tradebot_db"

# Auth and encryption
JWT_SECRET="replace-with-a-long-random-string"
ENCRYPTION_KEY="0123456789abcdef0123456789abcdef"   # MUST be exactly 32 chars

# AI provider (Anthropic Claude by default)
ANTHROPIC_API_KEY="sk-ant-api03-your-anthropic-key-here"
ANTHROPIC_MODEL="claude-sonnet-4-6"

# Binance network ("true" = Testnet, "false" = Mainnet)
BINANCE_TESTNET="true"

# External data APIs
COINDESK_API_KEY="your-coindesk-api-key-here"
SERPAPI_KEY="your-serpapi-key-here"

# Slack
SLACK_BOT_TOKEN="xoxb-your-slack-bot-token-here"
SLACK_SIGNING_SECRET="your-slack-signing-secret-here"
NEXT_PUBLIC_APP_URL="http://localhost:3000"

# Scheduler (optional — defaults shown)
MONITORING_INTERVAL_MINUTES=10
NOTIFY_ON_HOLD=true
OPPORTUNITY_SCAN_INTERVAL_MINUTES=15
OPPORTUNITY_SCAN_ENABLED=true
PORTFOLIO_REPORT_INTERVAL_MINUTES=20
PORTFOLIO_REPORT_AUTO_ENABLED=true
PENDING_SELL_TIMEOUT_MINUTES=5
```

---

## How It Works

```
 user prompt  ─►  market data + news + trends + sentiment  ─►  AI model  ─►  Binance buy
                                                                                  │
                                                                                  ▼
                                                                              Position
                                                                                  │
                                                                                  ▼
   ◄─── Slack DM with Confirm / Hold buttons ◄───  AI monitor (every N minutes)
                                                                                  │
                                                      stop loss or profit target ─► auto sell
```

**Buy.** You send a prompt and an amount. The API filters Binance for liquid markets in your quote asset, fetches news, Fear and Greed, and Google Trends, hands it all to the AI model, and places a market buy on whatever the model picks.

**Monitor.** A `node-cron` job re-evaluates every open position on a fixed interval. It pulls the live price, recomputes P&L, refreshes news, and asks the AI for HOLD, SELL, or SWITCH.

**Sell.** Stop loss and profit target sells fire automatically. AI-recommended sells go to Slack first; if you do not respond in the timeout window, the bot sells anyway to protect capital.

---

## Project Structure

```
Ai-Trade-Bot/
├── app/            Next.js App Router — pages and API route handlers
│   └── api/        Auth, trade, monitor, portfolio, scanner, sell, slack, user
├── components/     React components (landing, trade dashboard, UI primitives)
├── services/       Server logic — Binance, AI provider, monitor, scheduler, slack
│   └── data/       External data fetchers (news, fear & greed, trends, web search)
├── lib/            Auth, Prisma client, AES encryption, validators, contexts
├── hooks/          React hooks for shared data fetching
├── prisma/         Schema and migrations
├── scripts/        One-off scripts (e.g. db:clean)
└── types/          Ambient TypeScript declarations
```

---

## Deployment

Railway is recommended because the background `node-cron` scheduler needs a persistent Node.js process. Serverless platforms (Vercel, Netlify Functions, etc.) spin down between requests and silently break monitoring.

### 1. Create the project

1. Sign up at [railway.app](https://railway.app).
2. **New Project → Deploy from GitHub repo** and pick your fork of this repo.
3. Railway auto-detects Next.js and runs `npm run build` followed by `npm run start`.

### 2. Add PostgreSQL

1. In the same project, click **+ New → Database → Add PostgreSQL**.
2. Railway provisions the database and **automatically injects `DATABASE_URL`** into your service — you do not need to add it manually.

### 3. Set environment variables

Open your service's **Variables** tab and add the following. `DATABASE_URL` is already set by the Postgres plugin.

| Variable | Value | Notes |
|---|---|---|
| `JWT_SECRET` | long random string | Generate with `openssl rand -hex 32`. |
| `ENCRYPTION_KEY` | exactly 32 characters | Generate with `openssl rand -hex 16` (produces 32 hex chars). App crashes on first request if length ≠ 32. |
| `ANTHROPIC_API_KEY` | `sk-ant-api03-…` | From [console.anthropic.com](https://console.anthropic.com). |
| `ANTHROPIC_MODEL` | `claude-sonnet-4-6` | Optional. Omit to use the default. |
| `BINANCE_TESTNET` | `true` or `false` | `true` (default) for Testnet, `false` for Mainnet (real funds). Restart the service after changing this. |
| `COINDESK_API_KEY` | your key | Optional. News context for AI prompts. |
| `SERPAPI_KEY` | your key | Optional. Google Trends + `web_search` tool. |
| `SLACK_BOT_TOKEN` | `xoxb-…` | From your Slack app's OAuth page. |
| `SLACK_SIGNING_SECRET` | secret | From your Slack app's Basic Information page. |
| `NEXT_PUBLIC_APP_URL` | `https://<your-railway-domain>` | Get this from Railway's **Settings → Networking → Public Domain**. Used to embed dashboard links in Slack messages. |

The scheduler variables (`MONITORING_INTERVAL_MINUTES`, `NOTIFY_ON_HOLD`, etc.) are optional — leave them unset to use the defaults documented above, or set them in Variables if you want different intervals in production.

### 4. Apply database migrations

Migrations do not run automatically on each deploy. After the first successful deploy, run them once:

1. In your service, open the **⋯ menu → Run**.
2. Run: `npx prisma migrate deploy`

(If you prefer migrations to run on every deploy, change the `build` script in `package.json` to `prisma migrate deploy && prisma generate && next build`.)

### 5. Generate the public domain and update Slack

1. In Railway, go to **Settings → Networking → Generate Domain** if you have not already. Copy the URL.
2. Set `NEXT_PUBLIC_APP_URL` in Variables to that URL (this is read by the app to render the "View dashboard" link in Slack messages).
3. In your [Slack app settings](https://api.slack.com/apps), open **Interactivity & Shortcuts** and change the **Request URL** to `https://<your-railway-domain>/api/slack/actions`.
4. Reinstall the Slack app to your workspace if Slack prompts you.

### 6. Verify the deploy

1. Open `https://<your-railway-domain>` and sign up — confirms the database is reachable.
2. Watch the **Logs** tab on your first authenticated API call (sign-up or first trade). You should see `[scheduler] Active configuration:` followed by the cron job lines for monitoring, opportunity scan, and portfolio report.
3. Trigger a test trade and confirm a Slack DM arrives with working buttons.

### Updating env vars after deploy

Railway restarts the service automatically when you change a variable. The scheduler re-reads its env vars on boot, so any change to `MONITORING_INTERVAL_MINUTES`, `PENDING_SELL_TIMEOUT_MINUTES`, etc. takes effect on the next restart — no code change required.

---

## License

This product is built for showcase purposes only — intended to demonstrate technical capability, not a licensed product. See the [LICENSE](./LICENSE) file for the full notice.
