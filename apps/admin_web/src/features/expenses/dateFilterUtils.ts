export type DateRangePreset = 'all' | 'day' | 'weekly' | 'monthly' | 'yearly' | 'custom';

export const DATE_RANGE_OPTIONS: Array<{ value: DateRangePreset; label: string }> = [
  { value: 'all', label: 'All Dates' },
  { value: 'day', label: 'Day (Today)' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
  { value: 'custom', label: 'Customize Date' },
];

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDateRangeBounds(
  preset: DateRangePreset,
  customStart: string,
  customEnd: string,
): { start: string; end: string } | null {
  if (preset === 'all') return null;

  const now = new Date();
  const today = getTodayIso();

  if (preset === 'day') {
    return { start: today, end: today };
  }

  if (preset === 'weekly') {
    const dayOfWeek = now.getDay(); // 0 = Sun, 1 = Mon...
    const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMonday);
    const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return { start: fmt(monday), end: fmt(sunday) };
  }

  if (preset === 'monthly') {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const lastDay = new Date(y, now.getMonth() + 1, 0).getDate();
    return { start: `${y}-${m}-01`, end: `${y}-${m}-${String(lastDay).padStart(2, '0')}` };
  }

  if (preset === 'yearly') {
    const y = now.getFullYear();
    return { start: `${y}-01-01`, end: `${y}-12-31` };
  }

  return {
    start: customStart || '',
    end: customEnd || '',
  };
}

export function isDateInRange(
  dateIso: string | undefined | null,
  bounds: { start: string; end: string } | null,
): boolean {
  if (!bounds) return true;
  if (!dateIso) return false;
  if (bounds.start && dateIso < bounds.start) return false;
  if (bounds.end && dateIso > bounds.end) return false;
  return true;
}
