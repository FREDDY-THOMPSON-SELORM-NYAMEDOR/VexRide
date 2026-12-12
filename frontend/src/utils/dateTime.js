export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export const SHORT_MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

export const WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function formatDateKey(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateKey(dateKey) {
  const match = String(dateKey || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }
  return parsed;
}

export function addDays(date, days) {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

export function compareDateKeys(first, second) {
  if (!first || !second) return 0;
  if (first < second) return -1;
  if (first > second) return 1;
  return 0;
}

export function isDateDisabled(dateKey, { minDate, maxDate } = {}) {
  if (!parseDateKey(dateKey)) return true;
  if (minDate && compareDateKeys(dateKey, minDate) < 0) return true;
  if (maxDate && compareDateKeys(dateKey, maxDate) > 0) return true;
  return false;
}

export function clampDateKey(dateKey, { minDate, maxDate } = {}) {
  let result = parseDateKey(dateKey) ? dateKey : (minDate || formatDateKey(new Date()));
  if (minDate && compareDateKeys(result, minDate) < 0) result = minDate;
  if (maxDate && compareDateKeys(result, maxDate) > 0) result = maxDate;
  return result;
}

export function formatDisplayDate(dateKey, now = new Date()) {
  const date = parseDateKey(dateKey);
  if (!date) return dateKey || 'Choose date';

  const todayKey = formatDateKey(now);
  const tomorrowKey = formatDateKey(addDays(now, 1));
  const monthLabel = SHORT_MONTH_NAMES[date.getMonth()];
  const dayNum = date.getDate();

  if (dateKey === todayKey) return `Today, ${monthLabel} ${dayNum}`;
  if (dateKey === tomorrowKey) return `Tomorrow, ${monthLabel} ${dayNum}`;

  const weekday = SHORT_WEEKDAYS[date.getDay()];
  if (date.getFullYear() === now.getFullYear()) {
    return `${weekday}, ${monthLabel} ${dayNum}`;
  }
  return `${weekday}, ${monthLabel} ${dayNum}, ${date.getFullYear()}`;
}

export function formatFullDisplayDate(dateKey) {
  const date = parseDateKey(dateKey);
  if (!date) return dateKey || 'Choose date';
  return `${SHORT_WEEKDAYS[date.getDay()]}, ${SHORT_MONTH_NAMES[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

export function formatDateTimeDisplay(value, now = new Date()) {
  if (!value) return 'TBD';
  const raw = String(value).trim();
  if (/^\d{1,2}:\d{2}\s*(AM|PM)$/i.test(raw)) return raw;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return `${formatDisplayDate(formatDateKey(parsed), now)} • ${formatTime12hFromDate(parsed)}`;
}

export function parseTime12h(value, fallback = { hour: '7', minutes: '00', period: 'PM' }) {
  const match = String(value || '').trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return fallback;
  const hourNum = Number(match[1]);
  const minuteNum = Number(match[2]);
  if (hourNum < 1 || hourNum > 12 || minuteNum < 0 || minuteNum > 59) return fallback;
  return {
    hour: String(hourNum),
    minutes: String(minuteNum).padStart(2, '0'),
    period: match[3].toUpperCase()
  };
}

export function to24Hour(value, fallback = '18:00') {
  const match = String(value || '').trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return fallback;
  let hour = Number(match[1]);
  const minutes = match[2];
  const period = match[3].toUpperCase();
  if (hour < 1 || hour > 12) return fallback;
  if (period === 'PM' && hour !== 12) hour += 12;
  if (period === 'AM' && hour === 12) hour = 0;
  return `${String(hour).padStart(2, '0')}:${minutes}`;
}

export function from24Hour(value, fallback = '6:00 PM') {
  const match = String(value || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return fallback;
  const hour = Number(match[1]);
  const minutes = match[2];
  if (hour < 0 || hour > 23) return fallback;
  const displayHour = hour % 12 || 12;
  const period = hour >= 12 ? 'PM' : 'AM';
  return `${displayHour}:${minutes} ${period}`;
}

export function formatTime12hFromDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '9:00 AM';
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const displayHour = hours % 12 || 12;
  const period = hours >= 12 ? 'PM' : 'AM';
  return `${displayHour}:${minutes} ${period}`;
}

export function combineDateAndTime(dateKey, time12h) {
  const date = parseDateKey(dateKey);
  if (!date) return null;
  const time24 = to24Hour(time12h, '');
  if (!time24) return null;
  const [hourStr, minuteStr] = time24.split(':');
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    Number(hourStr),
    Number(minuteStr),
    0,
    0
  );
}

export function getDefaultDepartureDateTime(now = new Date()) {
  const departure = new Date(now.getTime() + 15 * 60 * 1000);
  const roundedMinutes = Math.ceil(departure.getMinutes() / 5) * 5;
  departure.setMinutes(roundedMinutes, 0, 0);
  return {
    date: formatDateKey(departure),
    time: formatTime12hFromDate(departure)
  };
}

export function getDefaultGroupSchedule(now = new Date()) {
  const tomorrow = addDays(now, 1);
  const tomorrowKey = formatDateKey(tomorrow);
  return {
    scheduleDate: tomorrowKey,
    time: '7:00 PM',
    joinDeadline: `${tomorrowKey}T18:00`
  };
}

export function splitLocalDateTime(value, fallbackDate, fallbackTime = '6:00 PM') {
  const match = String(value || '').trim().match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  if (!match) {
    return {
      date: fallbackDate || formatDateKey(new Date()),
      time: fallbackTime
    };
  }
  return {
    date: match[1],
    time: from24Hour(match[2], fallbackTime)
  };
}

export function joinLocalDateTime(dateKey, time12h) {
  return `${dateKey}T${to24Hour(time12h, '18:00')}`;
}

export function buildCalendarWeeks(year, monthIndex) {
  const firstDayOfMonth = new Date(year, monthIndex, 1);
  const startWeekday = firstDayOfMonth.getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;

  const cells = [];
  for (let index = 0; index < totalCells; index += 1) {
    const cellDate = new Date(year, monthIndex, index - startWeekday + 1);
    cells.push({
      dateKey: formatDateKey(cellDate),
      day: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === monthIndex
    });
  }

  const weeks = [];
  for (let offset = 0; offset < cells.length; offset += 7) {
    weeks.push(cells.slice(offset, offset + 7));
  }
  return weeks;
}
