// node check-build.mjs <dir> <base>
// Fails on what would break the page behind the CDN (inline scripts are blocked by its CSP,
// paths outside the base 404) or clobber the live sync files (a data/ folder in the build).
import { existsSync, readFileSync } from 'node:fs';

const [dir, base] = process.argv.slice(2);
const html = readFileSync(`${dir}/index.html`, 'utf8');
const problems = [];
for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
  if (!/\bsrc=/.test(attrs) && body.trim()) problems.push(`inline script: ${body.trim().slice(0, 60)}`);
}
for (const [, path] of html.matchAll(/(?:src|href)="(\/[^"]*)"/g)) {
  if (!path.startsWith(base)) problems.push(`path outside ${base}: ${path}`);
}
if (existsSync(`${dir}/data`)) problems.push('data/ is in the build, publishing it would overwrite the live sync files');
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`build check passed: ${dir} for base ${base}`);
