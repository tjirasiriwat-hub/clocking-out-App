/**
 * Server-authoritative time helpers.
 *
 * The database stores instants as ISO 8601 UTC strings; attendance_date is
 * the calendar date in the configured business timezone (Asia/Bangkok), so
 * a shift is grouped by local day regardless of the server's own TZ.
 *
 * Client-supplied time is never used anywhere. now() is the only source.
 */
const config = require('../config');

const TZ = config.timezone;

function now() {
  return new Date();
}

/** Extract Y/M/D/H/m/s for a Date in the business timezone. */
function partsInTz(date, timeZone = TZ) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const out = {};
  for (const { type, value } of fmt.formatToParts(date)) {
    if (type !== 'literal') out[type] = value;
  }
  // Intl can render midnight as "24" in some environments.
  if (out.hour === '24') out.hour = '00';
  return out;
}

/** YYYY-MM-DD for the given instant, in the business timezone. */
function businessDate(date = now()) {
  const p = partsInTz(date);
  return `${p.year}-${p.month}-${p.day}`;
}

/** YYYY-MM for the given instant, in the business timezone. */
function businessMonth(date = now()) {
  const p = partsInTz(date);
  return `${p.year}-${p.month}`;
}

/** HH:mm:ss in the business timezone. */
function formatTime(isoString) {
  if (!isoString) return null;
  const p = partsInTz(new Date(isoString));
  return `${p.hour}:${p.minute}:${p.second}`;
}

/** DD/MM/YYYY in the business timezone. */
function formatDate(isoString) {
  if (!isoString) return null;
  const p = partsInTz(new Date(isoString));
  return `${p.day}/${p.month}/${p.year}`;
}

/** DD/MM/YYYY HH:mm:ss — the display format required by the spec. */
function formatDateTime(isoString) {
  if (!isoString) return null;
  return `${formatDate(isoString)} ${formatTime(isoString)}`;
}

/** Whole minutes worked between two ISO instants; null if incomplete. */
function workedMinutes(checkInIso, checkOutIso) {
  if (!checkInIso || !checkOutIso) return null;
  const ms = new Date(checkOutIso).getTime() - new Date(checkInIso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  return Math.floor(ms / 60000);
}

/** Machine-readable {hours, minutes} plus a "9h 04m" display string. */
function workedDuration(checkInIso, checkOutIso) {
  const minutes = workedMinutes(checkInIso, checkOutIso);
  if (minutes === null) return null;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return {
    totalMinutes: minutes,
    hours,
    minutes: mins,
    display: `${hours}h ${String(mins).padStart(2, '0')}m`,
  };
}

/** First and last calendar day of a YYYY-MM month. */
function monthRange(monthStr) {
  const [year, month] = monthStr.split('-').map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: `${monthStr}-01`, to: `${monthStr}-${String(last).padStart(2, '0')}` };
}

module.exports = {
  now,
  businessDate,
  businessMonth,
  formatTime,
  formatDate,
  formatDateTime,
  workedMinutes,
  workedDuration,
  monthRange,
  timezone: TZ,
};
