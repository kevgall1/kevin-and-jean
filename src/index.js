require('dotenv').config();

const { App } = require('@slack/bolt');
const store = require('./store');
const slack = require('./slack');
const scheduler = require('./scheduler');

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  appToken: process.env.SLACK_APP_TOKEN,
  socketMode: true,
});

const DOORDASH_URL_REGEX = /https?:\/\/(?:www\.)?(?:doordash\.com|trycaviar\.com)\/[^\s<>"']+/gi;

function extractDoordashUrls(text) {
  if (!text || typeof text !== 'string') return [];
  const matches = text.match(DOORDASH_URL_REGEX) || [];
  return [...new Set(matches)];
}

// Slash command: /lunch-link <message with one or more URLs>
app.command('/lunch-link', async ({ command, ack, client }) => {
  await ack();
  const text = command.text || '';
  const urls = extractDoordashUrls(text);
  if (urls.length === 0) {
    await client.chat.postEphemeral({
      channel: command.channel_id,
      user: command.user_id,
      text: "No DoorDash URLs found. Paste one or more links, e.g. `/lunch-link https://doordash.com/...`",
    });
    return;
  }
  store.setLinks(urls);
  const msg = urls.length === 1
    ? "Today's lunch order link saved."
    : `Today's lunch order links saved (${urls.length} links).`;
  await client.chat.postMessage({
    channel: command.channel_id,
    text: msg,
  });
});

// Slash command: /lunch-ordered — "I've ordered" fallback
app.command('/lunch-ordered', async ({ command, ack, client }) => {
  await ack();
  store.addOrderedUserId(command.user_id);
  await client.chat.postEphemeral({
    channel: command.channel_id,
    user: command.user_id,
    text: "Got it — you're marked as ordered for today.",
  });
});

// Optional: first message in the channel each day that contains DoorDash URLs → save as today's links
app.message(async ({ message, client }) => {
  if (message.channel !== slack.CHANNEL_ID) return;
  if (message.bot_id) return;
  const text = message.text || '';
  const urls = extractDoordashUrls(text);
  if (urls.length === 0) return;
  const existing = store.getLinks();
  if (existing.length > 0) return; // already have links for today
  store.setLinks(urls);
  await client.chat.postMessage({
    channel: message.channel,
    text: urls.length === 1
      ? "Today's lunch order link saved from your message."
      : `Today's lunch order links saved (${urls.length} links) from your message.`,
  });
});

// "I've ordered" button (when we post a message with the button)
app.action('lunch_ordered_btn', async ({ body, ack, client }) => {
  await ack();
  const userId = body.user.id;
  store.addOrderedUserId(userId);
  try {
    const blocks = body.message.blocks || [];
    const withoutButton = blocks.filter((b) => b.type !== 'actions');
    const updated = [
      ...withoutButton,
      { type: 'section', text: { type: 'mrkdwn', text: `✓ <@${userId}> has ordered.` } },
    ];
    await client.chat.update({
      channel: body.channel.id,
      ts: body.message.ts,
      text: (body.message.text || '') + `\n✓ <@${userId}> has ordered.`,
      blocks: updated,
    });
  } catch (_) {
    // message may be too old to update
  }
});

(async () => {
  await app.start();
  scheduler.startScheduler(app);
  console.log('Lunch reminder bot is running');
})();
