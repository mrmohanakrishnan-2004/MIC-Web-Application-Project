export function createRunId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createTestCustomerName(runId = createRunId()) {
  return `PW TEST ${runId}`;
}

export function createTestNotes(runId = createRunId()) {
  return `PLAYWRIGHT_TEST_${runId}`;
}

export function createTestMobilePlaceholder(runId = createRunId()) {
  const digits = runId.replace(/[^0-9]/g, '').slice(0, 10).padEnd(10, '7');
  return digits;
}

export function createTestOrderReference(runId = createRunId()) {
  return `PW-ORDER-${runId.toUpperCase()}`;
}
