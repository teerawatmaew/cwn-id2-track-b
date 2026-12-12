import type { Page } from '@playwright/test';

export async function showEvidence(page: Page, title: string, data: unknown): Promise<void> {
  const safeTitle = escapeHtml(title);
  const body = escapeHtml(typeof data === 'string' ? data : JSON.stringify(data, null, 2));
  await page.setContent(`<!doctype html><html lang="th"><meta charset="utf-8"><title>${safeTitle}</title>
    <style>body{font:20px system-ui;background:#101827;color:#e5edf7;padding:32px}h1{color:#73d4ff}pre{white-space:pre-wrap;background:#182438;padding:24px;border-radius:12px}</style>
    <h1>${safeTitle}</h1><pre>${body}</pre></html>`);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
}
