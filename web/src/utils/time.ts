/** Tailors, shops and deliveries are in Pakistan, so every time is shown in Pakistan time. */
const timeZone = 'Asia/Karachi';
const dateFormat = new Intl.DateTimeFormat('en-PK', { timeZone, day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFormat = new Intl.DateTimeFormat('en-PK', {
  timeZone,
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});
const timeFormat = new Intl.DateTimeFormat('en-PK', { timeZone, hour: 'numeric', minute: '2-digit' });

/** "12 Nov 2026" */
export const formatDate = (value: string | Date) => dateFormat.format(new Date(value));
/** "12 Nov, 4:30 pm" */
export const formatDateTime = (value: string | Date) => dateTimeFormat.format(new Date(value));
/** "4:30 pm" */
export const formatTime = (value: string | Date) => timeFormat.format(new Date(value));

/** The next days in Pakistan as "2026-12-29", starting tomorrow (the server refuses earlier dates). */
export function nextDays(count: number, now = Date.now()): string[] {
  return Array.from({ length: count }, (_, index) => new Date(now + 5 * 3_600_000 + (index + 1) * 86_400_000).toISOString().slice(0, 10));
}

/** 10 o'clock in Pakistan on that day, wherever this browser is. */
export const pakistanTime = (day: string, hour: number) => new Date(`${day}T${String(hour).padStart(2, '0')}:00:00+05:00`);

/** "just now", "5 min ago", "3 h ago", "2 days ago", then the date. */
export function timeAgo(value: string | Date): string {
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} day${days > 1 ? 's' : ''} ago`;
  return formatDate(value);
}

/** "Good morning" / "Good afternoon" / "Good evening" for the dashboard greeting. */
export function greeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}
