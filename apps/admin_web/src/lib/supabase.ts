import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ??
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

const supabaseHostname = (() => {
  try {
    return new URL(supabaseUrl).hostname;
  } catch {
    return 'invalid-supabase-url';
  }
})();

const devFetch =
  import.meta.env.DEV && typeof fetch === 'function'
    ? async (input: RequestInfo | URL, init?: RequestInit) => {
        const request =
          input instanceof Request
            ? input
            : new Request(input, init);

        const requestUrl = new URL(request.url);
        const isSupabaseHost = requestUrl.hostname === supabaseHostname;
        const hasAuthorizationHeader = request.headers.has('authorization');
        const response = await fetch(request);

        if (isSupabaseHost) {
          console.debug('[supabase] request', {
            hostname: requestUrl.hostname,
            path: requestUrl.pathname,
            method: request.method,
            status: response.status,
            ok: response.ok,
            hasAuthorizationHeader,
          });
        }

        return response;
      }
    : undefined;

export const supabase = createClient(supabaseUrl, supabaseKey, devFetch ? { global: { fetch: devFetch } } : undefined);
