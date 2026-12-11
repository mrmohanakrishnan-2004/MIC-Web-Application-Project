export const shopkeeperDebugEnabled =
  typeof window !== 'undefined' &&
  window.location.hostname === 'mic-laundry-staging.pages.dev' &&
  new URLSearchParams(window.location.search).get('debugShopkeeper') === '1';

export const debugSearchValue = (value: string | null | undefined) => {
  if (!value) return '';
  return `[${value.length} chars]`;
};
