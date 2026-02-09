/**
 * Slack helpers: channel members, name matching DoorDash -> Slack, post reminders.
 */

const CHANNEL_ID = process.env.SLACK_CHANNEL_ID;

function normalizeName(s) {
  return (s || '').toLowerCase().trim().replace(/\s+/g, ' ');
}

/**
 * Get all member IDs in the channel (paginated).
 * @param {import('@slack/web-api').WebClient} client
 * @param {string} channelId
 * @returns {Promise<string[]>}
 */
async function getChannelMemberIds(client, channelId) {
  const ids = [];
  let cursor;
  do {
    const res = await client.conversations.members({
      channel: channelId || CHANNEL_ID,
      limit: 200,
      ...(cursor && { cursor }),
    });
    if (!res.ok || !res.members) break;
    ids.push(...res.members);
    cursor = res.response_metadata?.next_cursor;
  } while (cursor);
  return ids;
}

/**
 * Get display name and real name for each user. Returns Map<userId, { display_name, real_name }>.
 * @param {import('@slack/web-api').WebClient} client
 * @param {string[]} userIds
 * @returns {Promise<Map<string, { display_name: string, real_name: string }>>}
 */
async function getMemberProfiles(client, userIds) {
  const map = new Map();
  for (const id of userIds) {
    try {
      const r = await client.users.info({ user: id });
      if (r.ok && r.user) {
        const p = r.user.profile || {};
        map.set(id, {
          display_name: p.display_name || r.user.name || '',
          real_name: p.real_name || '',
        });
      }
    } catch (_) {
      // skip
    }
  }
  return map;
}

/**
 * Map DoorDash display names to Slack user IDs. A Slack user counts as "ordered" if
 * any DoorDash name matches their real_name or display_name (normalized).
 * @param {string[]} doordashNames
 * @param {Map<string, { display_name: string, real_name: string }>} memberProfiles
 * @returns {Set<string>} Slack user IDs that match a DoorDash name
 */
function mapDoordashNamesToSlackUserIds(doordashNames, memberProfiles) {
  const matched = new Set();
  const dNames = new Set(doordashNames.map(normalizeName));

  for (const [userId, profile] of memberProfiles) {
    const real = normalizeName(profile.real_name);
    const display = normalizeName(profile.display_name);
    if (!real && !display) continue;
    // Match if any DoorDash name is contained in or equals real/display, or vice versa
    for (const d of dNames) {
      if (
        real && (real === d || real.includes(d) || d.includes(real)) ||
        display && (display === d || display.includes(d) || d.includes(display))
      ) {
        matched.add(userId);
        break;
      }
    }
  }
  return matched;
}

/**
 * Compute the list of Slack user IDs who have not ordered (for @mentions).
 * @param {string[]} channelMemberIds
 * @param {Set<string>} orderedUserIds - from DoorDash mapping + Slack "I've ordered"
 * @param {string} botUserId - exclude bot from remind list
 * @returns {string[]}
 */
function getRemindList(channelMemberIds, orderedUserIds, botUserId) {
  const ordered = new Set(orderedUserIds);
  return channelMemberIds.filter((id) => id !== botUserId && !ordered.has(id));
}

/**
 * Post 15-minute reminder: one message, no @, with "I've ordered" button.
 * @param {import('@slack/web-api').WebClient} client
 * @param {string[]} links
 */
async function postReminder15(client, links = []) {
  const channel = CHANNEL_ID;
  let text = "Lunch order closes in 15 minutes – place your order if you haven't yet!";
  if (links.length > 0) {
    text += "\n" + links.map((u) => u.trim()).filter(Boolean).join("\n");
  } else {
    text += " (Post the order link when it's ready.)";
  }
  const blocks = [
    { type: 'section', text: { type: 'mrkdwn', text } },
    {
      type: 'actions',
      elements: [
        {
          type: 'button',
          text: { type: 'plain_text', text: "I've ordered" },
          action_id: 'lunch_ordered_btn',
        },
      ],
    },
  ];
  await client.chat.postMessage({ channel, text, blocks });
}

/**
 * Post 10- or 5-minute reminder: one message with @mentions for users who haven't ordered.
 * @param {import('@slack/web-api').WebClient} client
 * @param {string[]} mentionUserIds - Slack user IDs to @
 * @param {number} minutes - 10 or 5
 * @param {string[]} links
 */
async function postReminderMentions(client, mentionUserIds, minutes, links = []) {
  const channel = CHANNEL_ID;
  const mentions = mentionUserIds.map((id) => `<@${id}>`).join(' ');
  let text = `Lunch order closes in ${minutes} minutes! ${mentions} – please place your order.`;
  if (links.length > 0) {
    text += "\n" + links.map((u) => u.trim()).filter(Boolean).join("\n");
  }
  await client.chat.postMessage({ channel, text });
}

/**
 * Post "Everyone has ordered!" when remind list is empty at 10 or 5 min.
 * @param {import('@slack/web-api').WebClient} client
 * @param {number} minutes
 */
async function postEveryoneOrdered(client, minutes) {
  await client.chat.postMessage({
    channel: CHANNEL_ID,
    text: `Lunch order closes in ${minutes} minutes – everyone has ordered!`,
  });
}

module.exports = {
  getChannelMemberIds,
  getMemberProfiles,
  mapDoordashNamesToSlackUserIds,
  getRemindList,
  postReminder15,
  postReminderMentions,
  postEveryoneOrdered,
  CHANNEL_ID,
};
