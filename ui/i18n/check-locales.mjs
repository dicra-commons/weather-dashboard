// Checks the language files against locales/en.json: same keys, same {placeholders}, text in the language's own
// script. Strings left in English are reported as warnings. Exit 1 on an error.
//   node i18n/check-locales.mjs            every language
//   node i18n/check-locales.mjs hi ta ur   only these
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'locales');
const en = JSON.parse(readFileSync(join(dir, 'en.json'), 'utf8'));
const SCRIPTS = {
  Devanagari: /[ऀ-ॿ]/, Bengali: /[ঀ-৿]/, Gurmukhi: /[਀-੿]/, Gujarati: /[઀-૿]/,
  Oriya: /[଀-୿]/, Tamil: /[஀-௿]/, Telugu: /[ఀ-౿]/, Kannada: /[ಀ-೿]/,
  Malayalam: /[ഀ-ൿ]/, Arabic: /[؀-ۿݐ-ݿࢠ-ࣿ]/, OlChiki: /[᱐-᱿]/,
  MeeteiMayek: /[ꯀ-꯿ꫠ-꫿]/,
};
const SCRIPT_OF = {
  hi: 'Devanagari', mr: 'Devanagari', ne: 'Devanagari', mai: 'Devanagari', kok: 'Devanagari', doi: 'Devanagari',
  brx: 'Devanagari', sa: 'Devanagari', bn: 'Bengali', as: 'Bengali', pa: 'Gurmukhi', gu: 'Gujarati', or: 'Oriya',
  ta: 'Tamil', te: 'Telugu', kn: 'Kannada', ml: 'Malayalam', ur: 'Arabic', ks: 'Arabic', sd: 'Arabic',
  sat: 'OlChiki', mni: 'MeeteiMayek',
};
const holes = (s) => (s.match(/\{\w+\}/g) || []).sort().join(' ');
const only = process.argv.slice(2);
// every language of the menu needs its file; extra files are reported too
const present = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'en.json').map((f) => f.slice(0, -5));
const codes = [...new Set([...Object.keys(SCRIPT_OF), ...present])].filter((c) => !only.length || only.includes(c));
let errors = 0;
for (const code of codes) {
  const problems = [], warnings = [];
  let doc;
  try {
    doc = JSON.parse(readFileSync(join(dir, `${code}.json`), 'utf8'));
  } catch (e) {
    console.log(`FAIL ${code}: ${e.message}`);
    errors++;
    continue;
  }
  const script = SCRIPTS[SCRIPT_OF[code]];
  if (!script) problems.push(`no script known for ${code}`);
  for (const part of ['ui', 'phrases']) {
    const want = Object.keys(en[part]), have = Object.keys(doc[part] || {});
    for (const k of want.filter((k) => !have.includes(k))) problems.push(`${part} missing "${k}"`);
    for (const k of have.filter((k) => !want.includes(k))) problems.push(`${part} unknown "${k}"`);
    for (const k of want.filter((k) => have.includes(k))) {
      const source = en[part][k], text = doc[part][k];
      if (typeof text !== 'string' || !text.trim()) problems.push(`${part} "${k}" is empty`);
      else if (k.startsWith('date.') && text.split(',').length !== source.split(',').length) problems.push(`${part} "${k}" needs ${source.split(',').length} comma-separated names, has ${text.split(',').length}`);
      else if (holes(text) !== holes(source)) problems.push(`${part} "${k}" placeholders ${holes(text) || 'none'}, want ${holes(source) || 'none'}`);
      else if (script && !script.test(text)) (text === source ? warnings : problems).push(`${part} "${k}" has no ${SCRIPT_OF[code]} letters: "${text}"`);
    }
  }
  errors += problems.length;
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${code}${warnings.length ? ` (${warnings.length} left in English)` : ''}`);
  for (const p of problems.slice(0, 15)) console.log(`       ${p}`);
  for (const w of warnings.slice(0, 5)) console.log(`       warning: ${w}`);
}
console.log(errors ? `LANGUAGE FILES HAVE ${errors} PROBLEMS` : `language files ok (${codes.length})`);
process.exit(errors ? 1 : 0);
