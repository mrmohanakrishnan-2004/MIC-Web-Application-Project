import { test as base, type Page, type TestInfo } from '@playwright/test';

export type AuditEntry =
  | {
      kind: 'console-error' | 'console-warning';
      message: string;
      location?: string;
    }
  | {
      kind: 'page-error';
      message: string;
    }
  | {
      kind: 'failed-request';
      method: string;
      urlPath: string;
      status?: number;
    }
  | {
      kind: 'http-response';
      method: string;
      urlPath: string;
      status: number;
    }
  | {
      kind: 'timing';
      name: string;
      elapsedMs: number;
      warning?: boolean;
    }
  | {
      kind: 'route';
      path: string;
    }
  | {
      kind: 'step';
      name: string;
    };

export type AuditCollector = {
  entries: AuditEntry[];
  step: (name: string) => void;
  trackTiming: <T>(name: string, action: () => Promise<T> | T, warnAfterMs?: number) => Promise<T>;
  attach: (testInfo: TestInfo) => Promise<void>;
};

const redactUrl = (url: string) => {
  try {
    return new URL(url).pathname || '/';
  } catch {
    return url.split('?')[0] || url;
  }
};

const safeConsoleMessage = (message: string) =>
  message
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/eyJ[A-Za-z0-9._-]+/g, '[REDACTED_TOKEN]')
    .replace(/https?:\/\/[^\s)]+/g, (match) => {
      try {
        const parsed = new URL(match);
        return `${parsed.origin}${parsed.pathname}`;
      } catch {
        return '[REDACTED_URL]';
      }
    });

export function createAuditCollector(page: Page): AuditCollector {
  const entries: AuditEntry[] = [];

  const recordRoute = () => {
    entries.push({ kind: 'route', path: page.url() ? redactUrl(page.url()) : '/' });
  };

  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      entries.push({
        kind: message.type() === 'error' ? 'console-error' : 'console-warning',
        message: safeConsoleMessage(message.text()),
        location: message.location().url ? `${message.location().url}:${message.location().lineNumber}` : undefined,
      });
    }
  });

  page.on('pageerror', (error) => {
    entries.push({ kind: 'page-error', message: safeConsoleMessage(error.message) });
  });

  page.on('requestfailed', (request) => {
    entries.push({
      kind: 'failed-request',
      method: request.method(),
      urlPath: redactUrl(request.url()),
      status: request.failure()?.errorText ? undefined : undefined,
    });
  });

  page.on('response', (response) => {
    const status = response.status();
    if (status >= 400) {
      entries.push({
        kind: 'http-response',
        method: response.request().method(),
        urlPath: redactUrl(response.url()),
        status,
      });
    }
  });

  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) recordRoute();
  });

  recordRoute();

  return {
    entries,
    step(name) {
      entries.push({ kind: 'step', name });
    },
    async trackTiming(name, action, warnAfterMs = 2_500) {
      const started = Date.now();
      const result = await action();
      const elapsedMs = Date.now() - started;
      entries.push({ kind: 'timing', name, elapsedMs, warning: elapsedMs >= warnAfterMs });
      return result;
    },
    async attach(testInfo) {
      await testInfo.attach('audit-summary', {
        body: JSON.stringify(entries, null, 2),
        contentType: 'application/json',
      });
    },
  };
}

export const test = base;
