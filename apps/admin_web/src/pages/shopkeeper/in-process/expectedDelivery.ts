// Shared by the Operations list and its date filter. Older orders without a
// recorded due date retain the list's existing seven-day delivery estimate.
export const resolveExpectedDelivery = (expected: string | null | undefined, placed: string | null | undefined): string | null => {
  if (expected && Number.isFinite(new Date(expected).getTime())) return expected;
  if (!placed) return null;
  const date = new Date(placed);
  if (!Number.isFinite(date.getTime())) return null;
  date.setUTCDate(date.getUTCDate() + 7);
  return date.toISOString();
};

export const indiaDeliveryDay = (value: string | Date): string => {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (!Number.isFinite(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  return ['year', 'month', 'day'].map((type) => parts.find((part) => part.type === type)?.value).join('-');
};
