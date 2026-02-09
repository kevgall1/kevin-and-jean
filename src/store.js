const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
const STORE_FILE = path.join(DATA_DIR, 'store.json');

function getTodayKey() {
  const tz = process.env.TIMEZONE || 'America/Los_Angeles';
  const now = new Date();
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now); // YYYY-MM-DD
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readStore() {
  ensureDataDir();
  if (!fs.existsSync(STORE_FILE)) {
    return {};
  }
  try {
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function writeStore(data) {
  ensureDataDir();
  fs.writeFileSync(STORE_FILE, JSON.stringify(data, null, 2), 'utf8');
}

function getDay(data, dateKey) {
  if (!data[dateKey]) data[dateKey] = { links: [], orderedUserIds: [], reminded: {} };
  return data[dateKey];
}

function getTodaysData() {
  const data = readStore();
  return getDay(data, getTodayKey());
}

function getLinks() {
  return getTodaysData().links || [];
}

function setLinks(urls) {
  const data = readStore();
  const key = getTodayKey();
  getDay(data, key);
  data[key].links = Array.isArray(urls) ? urls : [urls];
  writeStore(data);
  return data[key].links;
}

function getOrderedUserIds() {
  return getTodaysData().orderedUserIds || [];
}

function addOrderedUserId(userId) {
  const data = readStore();
  const key = getTodayKey();
  getDay(data, key);
  if (!data[key].orderedUserIds.includes(userId)) {
    data[key].orderedUserIds.push(userId);
    writeStore(data);
  }
  return data[key].orderedUserIds;
}

function getReminded() {
  return getTodaysData().reminded || {};
}

function setReminded(minutes) {
  const data = readStore();
  const key = getTodayKey();
  getDay(data, key);
  if (!data[key].reminded) data[key].reminded = {};
  data[key].reminded[String(minutes)] = true;
  writeStore(data);
}

function wasRemindedAt(minutes) {
  return getReminded()[String(minutes)] === true;
}

module.exports = {
  getTodayKey,
  getLinks,
  setLinks,
  getOrderedUserIds,
  addOrderedUserId,
  getReminded,
  setReminded,
  wasRemindedAt,
};
