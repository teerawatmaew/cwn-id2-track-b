// Test helper (no tests of its own): lets Node's type stripping load lib/*.ts files that
// import each other without the ".ts" extension, the way Next.js resolves them.
// Import this first, then load the modules under test with a dynamic import().
import { register } from 'node:module';

const hook = `
export async function resolve(spec, ctx, next) {
  if (/^\\.{1,2}\\//.test(spec) && !/\\.[cm]?[jt]sx?$/.test(spec) && ctx.parentURL?.endsWith('.ts')) {
    try { return await next(spec + '.ts', ctx); } catch {}
  }
  return next(spec, ctx);
}`;

register('data:text/javascript,' + encodeURIComponent(hook), import.meta.url);
