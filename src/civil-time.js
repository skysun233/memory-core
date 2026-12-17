import { AsyncLocalStorage } from 'node:async_hooks';

// Epoch timestamps stay absolute. Only calendar-day arithmetic and display use this context.
const offsets = new AsyncLocalStorage();
export const calendarOffset = () => offsets.getStore() ?? null;
export const withCalendarOffset = (minutes, fn) => offsets.run(minutes, fn);

export function timestampOffset(raw) {
  if (typeof raw !== 'string') return null;
  const match = raw.match(/(?:^|T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)([+-])(\d{2}):?(\d{2})$/i);
  if (!match) return null;
  const hours = Number(match[2]), minutes = Number(match[3]);
  if (hours > 23 || minutes > 59 || (match[1] === '-' && !hours && !minutes)) return null;
  return (match[1] === '+' ? 1 : -1) * (hours * 60 + minutes);
}

// Store the wall clock as UTC fields. Mutating those fields then translating back
// avoids both host DST transitions and changes to the process-wide time zone.
class OffsetDate {
  constructor(timestamp, minutes) {
    this.shift = minutes * 60000;
    this.wall = new Date(timestamp + this.shift);
  }
  getFullYear() { return this.wall.getUTCFullYear(); }
  getMonth() { return this.wall.getUTCMonth(); }
  getDate() { return this.wall.getUTCDate(); }
  getDay() { return this.wall.getUTCDay(); }
  getHours() { return this.wall.getUTCHours(); }
  getMinutes() { return this.wall.getUTCMinutes(); }
  setHours(...args) { return this.wall.setUTCHours(...args) - this.shift; }
  setDate(day) { return this.wall.setUTCDate(day) - this.shift; }
  setFullYear(...args) { return this.wall.setUTCFullYear(...args) - this.shift; }
  getTime() { return this.wall.getTime() - this.shift; }
  valueOf() { return this.getTime(); }
  toDateString() {
    const week = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][this.wall.getUTCDay()];
    const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][this.wall.getUTCMonth()];
    return `${week} ${month} ${String(this.wall.getUTCDate()).padStart(2, '0')} ${this.wall.getUTCFullYear()}`;
  }
}

export function civilDate(...args) {
  const minutes = calendarOffset();
  if (minutes == null) return new Date(...args);
  const timestamp = args.length === 0 ? Date.now()
    : args.length === 1 ? args[0] : Date.UTC(...args) - minutes * 60000;
  return new OffsetDate(timestamp, minutes);
}
