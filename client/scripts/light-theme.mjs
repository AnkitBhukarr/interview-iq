// Builds src/theme-light.generated.css from src/style.css: every rule that sets a colour, repeated under
// :root[data-theme=light] with the colour turned for a light page. Hand-tuned surfaces live in src/theme-light.css.
// Run with --check to fail when the generated file is out of date.
import { readFileSync, writeFileSync } from 'node:fs';

const SOURCE = new URL('../src/style.css', import.meta.url);
const TARGET = new URL('../src/theme-light.generated.css', import.meta.url);
const PREFIX = ':root[data-theme=light]';

// Every declaration of these properties is repeated, whatever its value, so the light rules keep the same order and
// relative specificity as the dark ones.
const TEXT = new Set(['color', 'fill', 'stroke', 'stop-color', 'caret-color', 'text-decoration-color', 'column-rule-color', 'accent-color']);
const SURFACE = new Set(['background', 'background-color', 'background-image', 'border-color', 'border-top-color', 'border-right-color',
  'border-bottom-color', 'border-left-color', 'outline-color', 'box-shadow']);
const BORDER_SHORTHAND = /^(border|border-top|border-right|border-bottom|border-left|outline)$/;
const NAMED = { white: '#ffffff', black: '#000000' };

// Colour maths on #rrggbb[aa].
function parseHex(hex) {
  let h = hex.slice(1);
  if (h.length === 3 || h.length === 4) h = [...h].map(c => c + c).join('');
  const n = i => parseInt(h.slice(i, i + 2), 16) / 255;
  return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) : 1 };
}
function toHsl({ r, g, b }) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return { h: 0, s: 0, l, chroma: 0 };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l, chroma: d };
}
function fromHsl(h, s, l, a) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  const hex = v => Math.round(Math.min(1, Math.max(0, v + m)) * 255).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}${a < 1 ? Math.round(a * 255).toString(16).padStart(2, '0') : ''}`;
}
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// role: 'text' (text and lines on a page), 'surface' (fills, borders) or 'shadow'.
function turn(hex, role) {
  const rgb = parseHex(hex), { h, s, l, chroma } = toHsl(rgb);
  if (role === 'shadow' && l < 0.15 && rgb.a <= 0.6) return hex; // real shadows stay dark
  if (chroma < 0.15) return fromHsl(h, s, 1 - l, rgb.a); // greys and near-greys: dark ↔ light
  if (role === 'text') return fromHsl(h, Math.min(s, 0.85), clamp(1.1 - l, 0.28, 0.4), rgb.a); // accents dark enough to read on white
  if (rgb.a <= 0.5) return hex; // soft tints read the same on light pages
  return l < 0.35 ? fromHsl(h, s, 1 - l, rgb.a) : hex; // dark tinted panels become light tints; strong accents stay
}
const COLOR = /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b|\b(white|black)\b/g;
const hasColor = value => new RegExp(COLOR.source).test(value);
const turnAll = (value, role) => value.replace(COLOR, m => turn(NAMED[m] ?? m.toLowerCase(), role));

// A minimal CSS reader: rules, and @media/@supports blocks of rules. Keyframes and font faces are left alone.
function parse(text) {
  const items = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i);
    if (open < 0) break;
    const prelude = text.slice(i, open).trim();
    let depth = 1, j = open + 1;
    for (; j < text.length && depth; j++) depth += text[j] === '{' ? 1 : text[j] === '}' ? -1 : 0;
    const inner = text.slice(open + 1, j - 1);
    if (/^@(media|supports)\b/.test(prelude)) items.push({ at: prelude, children: parse(inner) });
    else if (!prelude.startsWith('@')) items.push({ selector: prelude, body: inner });
    i = j;
  }
  return items;
}
function declarations(body) {
  const out = [];
  let depth = 0, start = 0;
  for (let i = 0; i <= body.length; i++) {
    const c = body[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if ((c === ';' || i === body.length) && depth === 0) {
      const d = body.slice(start, i).trim();
      const colon = d.indexOf(':');
      if (colon > 0) out.push([d.slice(0, colon).trim().toLowerCase(), d.slice(colon + 1).trim()]);
      start = i + 1;
    }
  }
  return out;
}
// A strong accent behind the text (a button, a badge): its text keeps its colour.
function accentBackground(decls) {
  return decls.some(([p, v]) => (p === 'background' || p === 'background-color' || p === 'background-image') && (/var\(/.test(v) ||
    (v.match(COLOR) ?? []).some(m => { const rgb = parseHex(NAMED[m] ?? m); const { l, chroma } = toHsl(rgb); return chroma >= 0.15 && rgb.a > 0.5 && l >= 0.35; })));
}
function lightRule(selector, body) {
  if (selector.includes('data-theme')) return '';
  const decls = declarations(body);
  const keepText = accentBackground(decls);
  const out = [];
  for (const [prop, value] of decls) {
    const important = /!important$/.test(value) ? ' !important' : '';
    const v = value.replace(/\s*!important$/, '');
    if (TEXT.has(prop)) out.push(`${prop}:${keepText ? v : turnAll(v, 'text')}${important}`);
    else if (prop === 'box-shadow' || prop === 'text-shadow') out.push(`${prop}:${turnAll(v, 'shadow')}${important}`);
    else if (SURFACE.has(prop)) out.push(`${prop}:${turnAll(v, 'surface')}${important}`);
    // Border shorthands: only the colour, so widths and styles set elsewhere are untouched.
    else if (BORDER_SHORTHAND.test(prop) && hasColor(v)) out.push(`${prop}-color:${turnAll(v.match(COLOR)[0], 'surface')}${important}`);
    else if (prop.startsWith('background-') && decls.some(([p]) => p === 'background')) out.push(`${prop}:${v}${important}`);
  }
  if (!out.length) return '';
  const selectors = selector.split(/,(?![^(]*\))/).map(s => s.trim()).map(s => (s === ':root' || s === 'html' ? PREFIX : `${PREFIX} ${s}`));
  return `${selectors.join(',')}{${out.join(';')}}`;
}
function render(items) {
  return items.map(item => {
    if (item.at) { const inner = render(item.children); return inner ? `${item.at}{\n${inner}\n}` : ''; }
    return lightRule(item.selector, item.body);
  }).filter(Boolean).join('\n');
}

const css = readFileSync(SOURCE, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const output = `/* Generated by scripts/light-theme.mjs from style.css. Do not edit: change style.css or theme-light.css and run npm run theme. */\n${render(parse(css))}\n`;
if (process.argv.includes('--check')) {
  let current = '';
  try { current = readFileSync(TARGET, 'utf8'); } catch { /* missing */ }
  if (current.replace(/\r\n/g, '\n') !== output) { console.error('theme-light.generated.css is out of date: run npm run theme in client.'); process.exit(1); }
  console.log('Light theme is up to date.');
} else {
  writeFileSync(TARGET, output);
  console.log(`Wrote ${output.split('\n').length} lines to src/theme-light.generated.css`);
}
