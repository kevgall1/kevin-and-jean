const store = require('./store');
const doordash = require('./doordash');
const slack = require('./slack');

const TIMEZONE = process.env.TIMEZONE || 'America/Los_Angeles';
const ORDER_DEADLINE_TIME = process.env.ORDER_DEADLINE_TIME || '12:00'; // HH:mm
const CHECK_INTERVAL_MS = 60 * 1000; // 1 minute

// Cache scraped names for a few minutes so we don't re-scrape on every tick
let cachedDoordashNames = null;
let cachedDoordashNamesAt = 0;
const CACHE_TTL_MS = 4 * 60 * 1000; // 4 minutes

/** Current hour and minute in configured timezone (0-23, 0-59). */
function getCurrentTimeInTz() {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(new Date());
  const hour = parseInt(parts.find((p) => p.type === 'hour').value, 10);
  const minute = parseInt(parts.find((p) => p.type === 'minute').value, 10);
  return { hour, minute };
}

/** Minutes since midnight in TZ for deadline time (e.g. 12:00 -> 720). */
function getDeadlineMinutesSinceMidnight() {
  const [h, m] = ORDER_DEADLINE_TIME.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** Minutes until deadline (in TZ). Positive = deadline is in the future today. */
function minutesUntilDeadline() {
  const { hour, minute } = getCurrentTimeInTz();
  const nowMins = hour * 60 + minute;
  const deadlineMins = getDeadlineMinutesSinceMidnight();
  return deadlineMins - nowMins;
}

/** If we're in the 15, 10, or 5 minute window (with 1-min tolerance), return that number; else null. */
function whichReminder() {
  const mins = minutesUntilDeadline();
  if (mins >= 14 && mins <= 16) return 15;
  if (mins >= 9 && mins <= 11) return 10;
  if (mins >= 4 && mins <= 6) return 5;
  return null;
}

/**
 * Run one reminder check: see if we're at -15, -10, or -5 and post if not already sent.
 * @param {import('@slack/bolt').App} app
 */
async function runReminderCheck(app) {
  const channelId = slack.CHANNEL_ID;
  if (!channelId) return;

  const reminder = whichReminder();
  if (reminder === null) return;
  if (store.wasRemindedAt(reminder)) return;

  const client = app.client;
  const links = store.getLinks();
  let doordashNames = [];

  if (links.length > 0) {
    if (cachedDoordashNames !== null && Date.now() - cachedDoordashNamesAt < CACHE_TTL_MS) {
      doordashNames = cachedDoordashNames;
    } else {
      doordashNames = await doordash.scrapeAllAndUnion(links);
      cachedDoordashNames = doordashNames;
      cachedDoordashNamesAt = Date.now();
    }
  }

  const memberIds = await slack.getChannelMemberIds(client, channelId);
  const profiles = await slack.getMemberProfiles(client, memberIds);
  const fromDoordash = slack.mapDoordashNamesToSlackUserIds(doordashNames, profiles);
  const fromSlackCheckin = new Set(store.getOrderedUserIds());
  const orderedUserIds = new Set([...fromDoordash, ...fromSlackCheckin]);

  let botUserId;
  try {
    const auth = await client.auth.test();
    if (auth.ok) botUserId = auth.user_id;
  } catch (_) {}
  const remindList = slack.getRemindList(memberIds, orderedUserIds, botUserId);

  if (reminder === 15) {
    await slack.postReminder15(client, links);
    store.setReminded(15);
    console.log('[scheduler] Posted 15-min reminder');
  } else {
    if (remindList.length === 0) {
      await slack.postEveryoneOrdered(client, reminder);
    } else {
      await slack.postReminderMentions(client, remindList, reminder, links);
    }
    store.setReminded(reminder);
    console.log('[scheduler] Posted', reminder, '-min reminder, mentioned', remindList.length);
  }
}

/**
 * Start the scheduler loop. Call once after app is started.
 * @param {import('@slack/bolt').App} app
 */
function startScheduler(app) {
  setInterval(() => runReminderCheck(app).catch((err) => {
    console.error('[scheduler] Error:', err);
  }), CHECK_INTERVAL_MS);
  console.log('[scheduler] Started (checking every', CHECK_INTERVAL_MS / 1000, 's)');
}

module.exports = {
  startScheduler,
  runReminderCheck,
  getCurrentTimeInTz,
  minutesUntilDeadline,
};
