// The language of the page. The texts are written in Portuguese in the code; with ?lang=en (or after the
// "English" button) each one is looked up in en.js. A template is cut at its block tags, so the entries
// are sentences or paragraphs, with {0}, {1}… where the values go. What has no entry stays in Portuguese
// and is listed in window.__untranslated (the tests ask for an empty list).
import { EN } from './en.js';

const asked = new URLSearchParams(location.search).get('lang');
let kept = null;
try { if (asked) localStorage.setItem('brainzoom.lang', asked === 'en' ? 'en' : 'pt'); kept = localStorage.getItem('brainzoom.lang'); } catch { /* no storage: the address decides */ }
export const LANG = (asked || kept) === 'en' ? 'en' : 'pt';
const en = LANG === 'en', missing = new Set();
if (en) window.__untranslated = missing;

const SPLIT = /(<\/?(?:p|h2|h3|ul|ol|li|div|label|br|button|span|input)\b[^>]*>)/;
function segment(s) {
  const key = s.trim().replace(/\s+/g, ' ');
  if (!key) return s;
  const hit = EN[key];
  if (hit === undefined) { if (/[a-zà-ú]{4,}/.test(key.replace(/<[^>]*>/g, ''))) missing.add(key); return s; }
  return s.match(/^\s*/)[0] + hit + s.match(/\s*$/)[0];
}
const translate = (s) => s.split(SPLIT).map((x, i) => (i % 2 ? x : segment(x))).join('');
// tr('text') or tr`text with ${values}`
export function tr(s, ...v) {
  if (typeof s === 'string') return en ? translate(s) : s;
  if (!en) return s.reduce((a, x, i) => a + v[i - 1] + x);
  return translate(s.reduce((a, x, i) => a + `{${i - 1}}` + x)).replace(/\{(\d+)\}/g, (_, i) => v[i]);
}
// Every text inside a table of data. Only those that have an entry change: keys and colours stay.
export function trAll(o) {
  if (!en) return o;
  if (typeof o === 'string') return translate(o);
  if (Array.isArray(o)) return o.map(trAll);
  if (o && typeof o === 'object') for (const k in o) if (k !== 'key') o[k] = trAll(o[k]);
  return o;
}
export const decimal = (s) => (en ? s : s.replace('.', ','));

// the texts of index.html
if (en) {
  document.documentElement.lang = 'en';
  document.getElementById('langBtn').lang = 'pt-BR';
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, (n) => (n.parentElement.closest('script, #sources .sbox > :not(h2)') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
  while (walk.nextNode()) walk.currentNode.nodeValue = segment(walk.currentNode.nodeValue);
  for (const a of ['title', 'aria-label', 'placeholder']) for (const e of document.querySelectorAll(`body [${a}]`)) e.setAttribute(a, segment(e.getAttribute(a)));
  // "Data and sources" is a page of text of its own, made from README.en.md
  fetch('sources.en.html').then((r) => (r.ok ? r.text() : Promise.reject(r.status))).then((html) => {
    const box = document.querySelector('#sources .sbox');
    while (box.lastElementChild.tagName !== 'H2') box.lastElementChild.remove();
    box.insertAdjacentHTML('beforeend', html);
  }).catch((e) => console.warn('sources.en.html', e));
}
