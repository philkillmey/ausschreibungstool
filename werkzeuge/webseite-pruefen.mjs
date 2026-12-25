// Prüft eine Webseite oder einen RSS-Feed auf passende Ausschreibungen.
// Beachtet robots.txt, gibt sich nicht als Browser aus und liest nur Links, die nach Ausschreibung aussehen.
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import '../orte.js';
import '../filter.js';
import '../lesen.js';

const require = createRequire(import.meta.url), { WORT, NAHE } = globalThis.VergabeFilter, L = globalThis.Lesen;
export const AGENT = 'Ausschreibungstool/1.0', MAX_LINKS = 30, MAX_MB = 15;
const schlaf = ms => new Promise(f => setTimeout(f, ms));
let pdfjs;
async function pdfText(b) {
  if (!pdfjs) {
    const warn = console.warn; console.warn = () => {}; // PDF.js meldet fehlende Zeichenfunktionen, die hier niemand braucht
    try { pdfjs = require('../lib/pdf.min.js'); } finally { console.warn = warn; }
    pdfjs.GlobalWorkerOptions.workerSrc = fileURLToPath(new URL('../lib/pdf.worker.min.js', import.meta.url));
  }
  return (await L.pdf(pdfjs, new Uint8Array(b), 40)).text;
}
async function lade(url) {
  const r = await fetch(url, { headers: { 'user-agent': AGENT, accept: 'text/html,application/xhtml+xml,application/xml,application/pdf' }, signal: AbortSignal.timeout(25000) });
  if (r.status === 401 || r.status === 403 || r.status === 429) throw new Error(`Die Seite lehnt automatische Abrufe ab (${r.status}). Bitte dort selbst nachsehen.`);
  if (r.status === 404) throw new Error('Seite nicht gefunden (404). Bitte die Adresse prüfen.');
  if (!r.ok) throw new Error('Die Seite antwortet mit Fehler ' + r.status);
  const teile = []; let n = 0;
  for await (const t of r.body) { n += t.length; if (n > MAX_MB * 1e6) throw new Error('Datei ist größer als ' + MAX_MB + ' MB'); teile.push(t); }
  const b = Buffer.concat(teile), typ = r.headers.get('content-type') ?? '';
  if (/pdf/.test(typ) || b.subarray(0, 5).toString() === '%PDF-') return { art: 'pdf', text: await pdfText(b), url: r.url };
  if (!/html|xml|text/.test(typ)) return { art: 'andere', text: '', url: r.url };
  const cs = /charset=["']?([\w-]+)/i.exec(typ)?.[1] ?? /charset=["']?([\w-]+)/i.exec(b.subarray(0, 2000).toString('latin1'))?.[1] ?? 'utf-8';
  let s; try { s = new TextDecoder(cs).decode(b); } catch { s = b.toString('utf8'); }
  return { art: /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--.*?-->\s*)*<(?:rss|feed|rdf:RDF)/s.test(s) ? 'rss' : 'html', text: s, url: r.url };
}
// robots.txt: Regeln für alle Programme (*) und für uns
export async function erlaubnis(origin) {
  let txt = '';
  try { const r = await fetch(origin + '/robots.txt', { headers: { 'user-agent': AGENT }, signal: AbortSignal.timeout(15000) }); if (r.ok && !/html/.test(r.headers.get('content-type') ?? '')) txt = await r.text(); } catch { /* keine Regeln erreichbar */ }
  const regeln = []; let pause = 1, gilt = false, kopf = false;
  for (const z of txt.split('\n')) {
    const m = /^\s*([\w-]+)\s*:\s*([^#]*)/.exec(z); if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'user-agent') { if (!kopf) gilt = false; kopf = true; if (v === '*' || /ausschreibungstool/i.test(v)) gilt = true; continue; }
    kopf = false; if (!gilt) continue;
    if (k === 'crawl-delay') pause = Math.min(Number(v) || 1, 10);
    if ((k === 'disallow' || k === 'allow') && v) regeln.push([k === 'allow', v.length, new RegExp('^' + v.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\$$/, '$').replace(/\$(?!$)/g, '\\$'))]);
  }
  return { pause: pause * 1000, darf: u => { const p = new URL(u), w = p.pathname + p.search, t = regeln.filter(r => r[2].test(w)).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]; return !t || t[0]; } };
}
const ZEICHEN = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', shy: '', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', ndash: '–', mdash: '—', sup2: '²', euro: '€', bdquo: '„', ldquo: '“', rdquo: '”' };
const zeichen = s => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (g, d, h, n) => { const c = d ? +d : h ? parseInt(h, 16) : 0; return c ? (c < 0x110000 ? String.fromCodePoint(c) : '') : ZEICHEN[n] ?? g; });
const nackt = s => zeichen(s.replace(/<(?:br|\/p|\/div|\/li|\/tr|\/h\d|\/td|\/dd|\/dt)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t\r\f\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim();
const rumpf = h => h.replace(/<!--.*?-->/gs, '').replace(/<(script|style|nav|header|footer|noscript|svg|template|form)\b.*?<\/\1>/gis, ' ');
const VERGABE = /ausschreib|vergab|bekanntmach|submission|unterlagen|tender|\bvob\b|bauleist/i;
const LEER = /^(?:https?:|www\.|mehr|weiter|details?|download|pdf|zur|zum|hier|link|unterlagen|vergabeunterlagen|ansehen|öffnen)/i;
const VORBEI = /vergebene auftr|erteilte auftr|zuschlagserteilung|auftragserteilung|information über vergebene/i;

// Zerlegt eine Seite in Einträge: je Link der dazugehörige Text
function eintraege(html, basis) {
  const h = rumpf(html), out = [], re = /<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>(.*?)<\/a>/gis, links = [...h.matchAll(re)];
  links.forEach((m, i) => {
    let url; try { url = new URL(zeichen(m[1] ?? m[2]).trim(), basis); } catch { return; }
    if (!/^https?:$/.test(url.protocol)) return;
    url.hash = '';
    const eigen = nackt(m[3]).replace(/\n/g, ' '), vor = h.slice(i ? links[i - 1].index + links[i - 1][0].length : 0, m.index);
    const nach = h.slice(m.index + m[0].length, links[i + 1]?.index ?? h.length).split(/<h[1-6]\b/i)[0];
    // Sagt der Linktext selbst nichts aus ("Download", nackte Adresse), steht der Titel davor
    if (eigen.length > 12 && !LEER.test(eigen)) out.push({ url: url.href, titel: eigen, text: (eigen + '\n' + nackt(nach)).slice(0, 1500) });
    else {
      const k = [...vor.matchAll(/<h[1-6]\b/gi)].at(-1)?.index ?? 0, z = nackt(vor.slice(k)).slice(-1500), zl = z.split('\n').map(x => x.trim()).filter(x => x.length > 8);
      if (zl.length) out.push({ url: url.href, titel: zl[0].replace(/^\d+\.\s*/, ''), text: z });
    }
  });
  return out;
}

// Gibt { treffer, gelesen, links, hinweis, bekannt } zurück. bekannt: schon gelesene Detailseiten, damit sie nicht jedes Mal neu geladen werden.
export async function pruefeWebseite(quelle, bekannt = {}, jetzt = new Date()) {
  const start = new URL(quelle.url), regel = await erlaubnis(start.origin), treffer = new Map(), neu = {};
  if (!regel.darf(start.href)) throw new Error('Die Seite untersagt automatisches Auslesen (robots.txt). Bitte dort selbst nachsehen.');
  const seite = await lade(start.href);
  const melde = (e, text) => {
    text = L.sauber(text).slice(0, 20000);
    if (VORBEI.test(e.titel) || !(WORT.test(e.titel) || WORT.test(text) || NAHE.test(e.titel))) return;
    const f = L.fristAusText(text, jetzt);
    treffer.set(e.url, { id: 'web-' + createHash('sha1').update(e.url).digest('hex').slice(0, 16), titel: L.sauber(e.titel).trim().slice(0, 200), ag: quelle.name, ort: '', nuts: [], cpv: [], web: quelle.name,
      verfahren: 'Fund auf Webseite', text: text.slice(0, 4000), url: e.url, nummer: L.nummer(text), frist: f.frist, fristText: f.art, ...(f.teilnahme ? { teilnahme: true } : {}) });
  };
  let liste, details = 0;
  if (seite.art === 'rss') {
    const feld = (x, n) => { const m = new RegExp(`<${n}\\b[^>]*>(.*?)</${n}>`, 'is').exec(x)?.[1] ?? ''; return nackt(zeichen(m.replace(/<!\[CDATA\[(.*?)\]\]>/gs, '$1'))); };
    liste = [...seite.text.matchAll(/<(item|entry)\b.*?<\/\1>/gis)].map(m => ({ url: feld(m[0], 'link') || /<link[^>]*href="([^"]+)"/i.exec(m[0])?.[1] || start.href, titel: feld(m[0], 'title'), text: [feld(m[0], 'title'), feld(m[0], 'description') || feld(m[0], 'summary')].join('\n') }));
  } else if (seite.art === 'pdf') liste = [{ url: start.href, titel: quelle.name, text: seite.text }];
  else liste = eintraege(seite.text, seite.url);

  const gesehen = new Set([start.href]);
  for (const e of liste) {
    if (!/^https?:/.test(e.url)) continue;
    const passt = VERGABE.test(e.url + ' ' + e.text) || /\.pdf(?:$|\?)/i.test(e.url) || seite.art !== 'html';
    if (!passt) continue;
    melde(e, e.text);
    if (gesehen.has(e.url) || seite.art === 'pdf') continue;
    gesehen.add(e.url);
    // Detailseite nur auf derselben Website und nur, wenn die Liste selbst nichts verrät
    if (treffer.has(e.url) && treffer.get(e.url).frist || new URL(e.url).hostname !== start.hostname || !regel.darf(e.url)) continue;
    if (!VERGABE.test(new URL(e.url).pathname + ' ' + e.titel) && !/\.pdf(?:$|\?)/i.test(e.url)) continue;
    let text = bekannt[e.url];
    if (text === undefined) {
      if (details >= MAX_LINKS) continue;
      details++; await schlaf(regel.pause);
      try { const d = await lade(e.url); text = d.art === 'html' ? nackt(rumpf(d.text)) : d.text; } catch { continue; }
      text = WORT.test(L.sauber(text)) ? text.slice(0, 20000) : '';
    }
    neu[e.url] = text;
    // Sammelseiten mit vielen Links sind keine einzelne Ausschreibung
    if (text && (L.fristAusText(text, jetzt).frist || /\.pdf(?:$|\?)/i.test(e.url))) melde(e, text);
  }
  const hinweis = !liste.length ? 'Keine lesbaren Einträge gefunden. Manche Seiten bauen ihre Liste erst im Browser auf, die kann das Tool nicht lesen.' : '';
  return { treffer: [...treffer.values()].filter(t => !t.frist || new Date(t.frist) > jetzt), links: liste.length, hinweis, bekannt: neu };
}
