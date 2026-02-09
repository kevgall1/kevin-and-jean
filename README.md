# Kevin and Jean <3

Slack bot that reminds your team before your daily lunch order deadline.  
**Contributors:** Kevin & Jean.

## Publish to GitHub and add Jean

1. **Create the repo on GitHub**  
   Go to [github.com/new](https://github.com/new). Name it `kevin-and-jean` (or whatever you like). Don’t add a README or .gitignore (you already have them). Create the repo.

2. **Push this project** (from your machine):
   ```bash
   cd kevin-and-jean
   git remote add origin https://github.com/YOUR_USERNAME/kevin-and-jean.git
   git push -u origin main
   ```
   Replace `YOUR_USERNAME` with your GitHub username.

3. **Add Jean as a collaborator**  
   On GitHub: repo → **Settings** → **Collaborators** → **Add people**. Enter Jean’s GitHub username or email and send the invite. Posts in the channel at 15, 10, and 5 minutes before the deadline—at 10 and 5 it @mentions only people who haven’t ordered yet. Supports multiple DoorDash group order links (scrapes each and merges “who has ordered”) and an “I’ve ordered” fallback.

## What it does

- **15 min before deadline**: One message in the channel (no @) with the day’s order link(s) and an “I’ve ordered” button.
- **10 and 5 min before**: One message that @mentions only people who haven’t ordered yet, plus the link(s).
- **Who has ordered**: Optional DoorDash link(s) provided by the team each day; the bot scrapes every link and treats someone as ordered if they appear on any link. Fallback: slash command `/lunch-ordered` or the “I’ve ordered” button.
- **Daily links**: Someone runs `/lunch-link` and pastes one or more DoorDash URLs (in the same message). Or the first message in the channel that day that contains DoorDash URL(s) is used automatically.

## Setup

### 1. Create a Slack app

1. Go to [api.slack.com/apps](https://api.slack.com/apps) and **Create New App** → **From scratch**.
2. **OAuth & Permissions** → Bot Token Scopes: add `chat:write`, `users:read`, `channels:read`, `groups:read` (if you use a private channel), and `commands`.
3. **Socket Mode**: turn **Enable Socket Mode** On. Create an **App-Level Token** (Basic Information → App-Level Tokens) with scope `connections:write`.
4. **Install to Workspace** and copy the **Bot User OAuth Token** (starts with `xoxb-`).

### 2. Slash commands

- **Slash Commands** → Create New Command:
  - Command: `/lunch-link`
  - Short description: `Set today's lunch order link(s) (one or more DoorDash URLs)`
- Create another:
  - Command: `/lunch-ordered`
  - Short description: `Mark yourself as having ordered lunch today`

### 3. Invite the bot and get channel ID

- Invite the app to your channel: `/invite @YourAppName`.
- Right‑click the channel → **View channel details** → copy the **Channel ID** (e.g. `C01234567`).

### 4. Install and run

```bash
cd kevin-and-jean
cp .env.example .env
# Edit .env and set:
#   SLACK_BOT_TOKEN, SLACK_APP_TOKEN, SLACK_CHANNEL_ID
#   ORDER_DEADLINE_TIME (e.g. 12:00), TIMEZONE (e.g. America/Los_Angeles)

npm install
npx playwright install chromium   # first time only, for DoorDash scraping
npm start
```

For development with auto-restart:

```bash
npm run dev
```

## Environment variables

| Variable | Required | Description |
|----------|----------|-------------|
| `SLACK_BOT_TOKEN` | Yes | Bot User OAuth Token (`xoxb-...`) |
| `SLACK_APP_TOKEN` | Yes | App-Level Token for Socket Mode (`xapp-...`) |
| `SLACK_CHANNEL_ID` | Yes | Channel ID where reminders are posted |
| `ORDER_DEADLINE_TIME` | Yes | 24h time, e.g. `12:00` |
| `TIMEZONE` | No | IANA timezone (default: `America/Los_Angeles`) |
| `DOORDASH_BROWSER_PROFILE_PATH` | No | Path to Chrome user data dir if DoorDash requires login |
| `DATA_DIR` | No | Directory for `store.json` (default: `./data`) |

## Usage

1. **Set today’s link(s)**  
   In the channel, run:
   ```text
   /lunch-link https://doordash.com/... https://doordash.com/...
   ```
   Or just post a message that contains one or more DoorDash URLs; the first such message each day is used.

2. **Reminders**  
   The bot posts automatically at 15, 10, and 5 minutes before the deadline. At 15 min it includes an “I’ve ordered” button; at 10 and 5 it @mentions only people who haven’t ordered (from DoorDash scrape + button/command).

3. **“I’ve ordered”**  
   Click the button in the 15‑min message, or run `/lunch-ordered`.

## DoorDash scraping

The bot tries to scrape each DoorDash group order URL to see who has ordered. This is best-effort: DoorDash has no public API, so we use a headless browser and DOM parsing. If the page requires login, set `DOORDASH_BROWSER_PROFILE_PATH` to a Chrome profile path where you’re already logged in. If scraping fails or returns no names, only the “I’ve ordered” / `/lunch-ordered` list is used for @mentions. You can tune selectors in `src/doordash.js` if DoorDash changes their page structure.

## Data

State is stored in `data/store.json` (or `DATA_DIR/store.json`): today’s links, user IDs who clicked “I’ve ordered” or used `/lunch-ordered`, and which reminder windows have already been sent. It resets per day (by your configured timezone).
