export const normalizeIndianMobile = (value: string) => {
  const digits = value.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 13 && digits.startsWith('091')) return digits.slice(3);
  return digits;
};

export const normalizeCanonicalMobile = (value: string) => {
  const digits = normalizeIndianMobile(value);
  return /^\d{10}$/.test(digits) ? `91${digits}` : '';
};

export const createInternalAuthEmail = (mobile: string) => {
  const canonicalMobile = normalizeCanonicalMobile(mobile);
  return canonicalMobile ? `mic.staff.${canonicalMobile}@auth.invalid` : '';
};
