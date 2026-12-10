/**
 * Shared Weekly Billing Cycle Utilities
 * Aligns weekly rental start & renewal dates to the admin-configured Weekly Payment Day
 * using IST (Asia/Kolkata, UTC+05:30) calendar math.
 */

export const WEEKLY_PAYMENT_DAYS = [
  { value: 'tuesday', label: 'Tuesday (Every Tue)', short: 'Tue' },
  { value: 'monday', label: 'Monday (Every Mon)', short: 'Mon' },
  { value: 'wednesday', label: 'Wednesday (Every Wed)', short: 'Wed' },
  { value: 'thursday', label: 'Thursday (Every Thu)', short: 'Thu' },
  { value: 'friday', label: 'Friday (Every Fri)', short: 'Fri' },
  { value: 'saturday', label: 'Saturday (Every Sat)', short: 'Sat' },
  { value: 'sunday', label: 'Sunday (Every Sun)', short: 'Sun' },
  { value: 'rolling', label: 'Rolling (+7 Days from Start)', short: 'Rolling' },
];

const WEEKDAY_INDEX = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function normalizeWeeklyPaymentDay(day) {
  const val = String(day || 'tuesday').toLowerCase().trim();
  if (val === 'rolling') return 'rolling';
  return Object.prototype.hasOwnProperty.call(WEEKDAY_INDEX, val) ? val : 'tuesday';
}

export function getWeeklyPaymentDayLabel(day) {
  const norm = normalizeWeeklyPaymentDay(day);
  const found = WEEKLY_PAYMENT_DAYS.find((d) => d.value === norm);
  return found ? found.label : 'Tuesday (Every Tue)';
}

export function getWeeklyPaymentDayName(day) {
  const norm = normalizeWeeklyPaymentDay(day);
  if (norm === 'rolling') return 'Rolling (+7 Days)';
  return norm.charAt(0).toUpperCase() + norm.slice(1);
}

/**
 * Given a base Date (or ISO string) and a weeklyPaymentDay ('tuesday', 'rolling', etc.),
 * computes the next due Date after `cyclesCount` cycles.
 */
export function computeNextWeeklyDueDate(baseDateInput = new Date(), weeklyPaymentDay = 'tuesday', cyclesCount = 1) {
  const base = baseDateInput instanceof Date ? new Date(baseDateInput.getTime()) : new Date(baseDateInput || Date.now());
  const safeBase = isNaN(base.getTime()) ? new Date() : base;
  const cycles = Math.max(1, parseInt(cyclesCount, 10) || 1);
  const mode = normalizeWeeklyPaymentDay(weeklyPaymentDay);

  if (mode === 'rolling') {
    return new Date(safeBase.getTime() + cycles * 7 * DAY_MS);
  }

  const targetDayIndex = WEEKDAY_INDEX[mode];
  const istTime = new Date(safeBase.getTime() + IST_OFFSET_MS);
  const currentIstDay = istTime.getUTCDay();

  let daysUntilTarget = (targetDayIndex - currentIstDay + 7) % 7;
  if (daysUntilTarget === 0) {
    daysUntilTarget = 7;
  }

  const totalDaysToAdd = daysUntilTarget + (cycles - 1) * 7;
  return new Date(safeBase.getTime() + totalDaysToAdd * DAY_MS);
}

export function computeCycleNextDueDate({
  baseDate = new Date(),
  planType = 'weekly',
  weeklyPaymentDay = 'tuesday',
  cyclesCount = 1,
} = {}) {
  const pType = String(planType || '').toLowerCase();
  const base = baseDate instanceof Date ? new Date(baseDate.getTime()) : new Date(baseDate || Date.now());
  const safeBase = isNaN(base.getTime()) ? new Date() : base;
  const cycles = Math.max(1, parseInt(cyclesCount, 10) || 1);

  if (pType.includes('monthly') || pType.includes('30')) {
    return new Date(safeBase.getTime() + cycles * 30 * DAY_MS);
  }
  if (pType.includes('daily') || pType.includes('1')) {
    return new Date(safeBase.getTime() + cycles * 1 * DAY_MS);
  }
  return computeNextWeeklyDueDate(safeBase, weeklyPaymentDay, cycles);
}

/**
 * Returns IST calendar YYYY-MM-DD string for any Date or ISO string.
 */
export function getIstDateString(dateInput = new Date()) {
  const d = dateInput instanceof Date ? new Date(dateInput.getTime()) : new Date(dateInput || Date.now());
  if (isNaN(d.getTime())) return '';
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  return ist.toISOString().slice(0, 10);
}

/**
 * Converts a YYYY-MM-DD date string to an ISO timestamp anchored at 12:00 IST (06:30 UTC)
 * so calendar dates never shift across UTC/IST boundaries.
 */
export function istDateStringToNoonIso(dateStr) {
  if (!dateStr) return new Date().toISOString();
  const clean = String(dateStr).trim().slice(0, 10);
  const parsed = new Date(`${clean}T12:00:00+05:30`);
  return isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

const WEEKDAY_NAMES_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Returns IST weekday name ('Tuesday' or 'Tue') for a Date/ISO input.
 */
export function getIstWeekdayName(dateInput, short = false) {
  if (!dateInput) return '';
  const d = dateInput instanceof Date ? new Date(dateInput.getTime()) : new Date(dateInput);
  if (isNaN(d.getTime())) return '';
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  const idx = ist.getUTCDay();
  return short ? WEEKDAY_NAMES_SHORT[idx] : WEEKDAY_NAMES_FULL[idx];
}

/**
 * Whole calendar day difference between two dates in IST (to - from).
 */
export function istCalendarDaysDiff(fromInput, toInput) {
  const fromStr = getIstDateString(fromInput);
  const toStr = getIstDateString(toInput);
  if (!fromStr || !toStr) return 0;
  const fromMs = Date.parse(`${fromStr}T00:00:00Z`);
  const toMs = Date.parse(`${toStr}T00:00:00Z`);
  return Math.round((toMs - fromMs) / DAY_MS);
}

/**
 * Checks if a rental's due date lands on the configured weeklyPaymentDay (in IST).
 */
export function isAlignedToWeeklyDay(dateInput, weeklyPaymentDay = 'tuesday') {
  const mode = normalizeWeeklyPaymentDay(weeklyPaymentDay);
  if (mode === 'rolling') return true;
  if (!dateInput) return false;
  const d = dateInput instanceof Date ? new Date(dateInput.getTime()) : new Date(dateInput);
  if (isNaN(d.getTime())) return false;
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  return ist.getUTCDay() === WEEKDAY_INDEX[mode];
}

/**
 * Returns upcoming occurrences of `weeklyPaymentDay` on or after `minDateInput` (IST),
 * along with pro-rata day counts relative to `anchorDateInput`.
 */
export function getUpcomingWeeklyCycleTargets({
  weeklyPaymentDay = 'tuesday',
  anchorDateInput = new Date(),
  minDateInput = new Date(),
  count = 3,
} = {}) {
  const mode = normalizeWeeklyPaymentDay(weeklyPaymentDay);
  const effectiveIdx = mode === 'rolling'
    ? new Date((anchorDateInput ? new Date(anchorDateInput).getTime() : Date.now()) + IST_OFFSET_MS).getUTCDay()
    : WEEKDAY_INDEX[mode];

  const anchorStr = getIstDateString(anchorDateInput || new Date());
  const minStr = getIstDateString(minDateInput || new Date());
  const baseStr = anchorStr && minStr && anchorStr > minStr ? anchorStr : (minStr || anchorStr);

  const baseUtc = new Date(`${baseStr}T12:00:00+05:30`);
  const baseIst = new Date(baseUtc.getTime() + IST_OFFSET_MS);
  const baseDay = baseIst.getUTCDay();

  let offset = (effectiveIdx - baseDay + 7) % 7;
  if (offset === 0 && (!anchorStr || !minStr || anchorStr >= minStr)) {
    // If current anchor is already on the target weekday (today or future), advance 1 week
    offset = 7;
  }

  const results = [];
  for (let i = 0; i < count; i++) {
    const targetMs = baseUtc.getTime() + (offset + i * 7) * DAY_MS;
    const targetDate = new Date(targetMs);
    const dateStr = getIstDateString(targetDate);
    const daysCovered = Math.max(0, istCalendarDaysDiff(anchorDateInput || new Date(), targetDate));
    results.push({
      dateStr,
      isoNoon: istDateStringToNoonIso(dateStr),
      weekdayShort: getIstWeekdayName(targetDate, true),
      weekdayFull: getIstWeekdayName(targetDate, false),
      daysCovered,
      shortDateLabel: targetDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }),
    });
  }
  return results;
}
