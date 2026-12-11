export type PaymentReviewEvent = {
  id: string;
  recorded_at: string;
  order_number: string;
  actor: string;
  verified: boolean;
  fields: Record<string, [string | null, string | null]>;
};

export function reviewTime(timestamp: string) {
  return new Date(timestamp).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: true }) + ' IST';
}

export function describeReview(event: PaymentReviewEvent) {
  const details = Object.entries(event.fields).map(([field, [before, after]]) =>
    field + ': ' + (before ?? '—') + ' → ' + (after ?? '—'));
  if (event.verified) details.push('Verified payment');
  return details.join(' · ') || 'Reviewed payment';
}
