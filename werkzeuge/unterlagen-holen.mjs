// Lädt die öffentlichen Vergabeunterlagen einer Ausschreibung von der Vergabeplattform Sachsen (Staatsbetrieb SIB).
// Die Plattform stellt sie laut Teilnahmebedingungen (Stand 01/2022) ohne Registrierung, unentgeltlich und
// uneingeschränkt bereit. Andere Plattformen erst nach Prüfung ihrer Bedingungen aufnehmen, evergabe.de nur mit Erlaubnis.
import { createRequire } from 'node:module';
import { erlaubnis, AGENT } from './webseite-pruefen.mjs';

const fflate = createRequire(import.meta.url)('../lib/fflate.js');
const HOST = 'https://www.sachsen-vergabe.de', MAX = 200e6;
export const kannHolen = url => { try { const u = new URL(url); return u.origin === HOST && u.pathname.startsWith('/NetServer/'); } catch { return false; } };

// Sucht auf der Unterlagen-Seite die höchste Version. Nur die ist gültig.
export function neuesteVersion(html) {
  return [...html.matchAll(/<tr\b.*?<\/tr>/gs)].map(([z]) => {
    const oid = /data-oid="([\w-]*SpecificationVersion[\w-]*)"/.exec(z)?.[1], zellen = [...z.matchAll(/<td\b[^>]*>(.*?)<\/td>/gs)].map(m => m[1].replace(/<[^>]+>/g, ' ').trim());
    return oid && { oid, version: Number(zellen[0]) || 0, datum: /\d\d\.\d\d\.\d{4}(?: \d\d:\d\d)?/.exec(z)?.[0] ?? '' };
  }).filter(Boolean).sort((a, b) => b.version - a.version)[0];
}

export async function holeUnterlagen(url) {
  if (!kannHolen(url)) throw new Error('Von dieser Plattform kann das Tool die Unterlagen nicht selbst laden.');
  const regel = await erlaubnis(HOST), kekse = new Map();
  const hole = async (u, ms) => {
    if (!regel.darf(u)) throw new Error('Die Plattform untersagt den automatischen Abruf. Bitte dort selbst herunterladen.');
    const r = await fetch(u, { headers: { 'user-agent': AGENT, cookie: [...kekse].map(k => k.join('=')).join('; ') }, signal: AbortSignal.timeout(ms) });
    if (new URL(r.url).origin !== HOST) throw new Error('Die Plattform leitet auf eine andere Seite weiter. Bitte dort selbst herunterladen.');
    if (!r.ok) throw new Error(`Die Plattform antwortet mit Fehler ${r.status}. Bitte dort selbst herunterladen.`);
    for (const c of r.headers.getSetCookie()) { const m = /^([^=]+)=([^;]*)/.exec(c); if (m) kekse.set(m[1], m[2]); }
    return r;
  };
  const seite = await (await hole(url, 30000)).text(), weg = /href="(TenderingProcedureDetails\?function=_Details[^"]+)"/.exec(seite)?.[1];
  if (/Sichtbarkeitszeitraum[^<]*abgelaufen/i.test(seite)) throw new Error('Die Ausschreibung ist auf der Plattform nicht mehr sichtbar. Vermutlich ist sie schon beendet.');
  if (!weg) throw new Error('Auf der Plattform sind keine Unterlagen verlinkt.');
  const v = neuesteVersion(await (await hole(new URL(weg.replace(/&amp;/g, '&'), HOST + '/NetServer/').href, 30000)).text());
  if (!v) throw new Error('Auf der Plattform liegen noch keine Unterlagen.');
  const r = await hole(`${HOST}/NetServer/TenderingProcedureDetails?function=_DownloadTenderDocuments&documentOID=${v.oid}`, 180000);
  const teile = []; let n = 0;
  for await (const t of r.body) { n += t.length; if (n > MAX) throw new Error('Die Unterlagen sind zu groß. Bitte selbst herunterladen.'); teile.push(t); }
  const zip = Buffer.concat(teile);
  if (zip.subarray(0, 2).toString() !== 'PK') throw new Error('Die Plattform hat kein Archiv geliefert. Bitte dort selbst herunterladen.');
  return { ...v, zip, lv: leistungsverzeichnis(zip) };
}

// Aus dem Archiv nur das Leistungsverzeichnis: GAEB zuerst, sonst PDFs, die danach heißen.
export function leistungsverzeichnis(zip) {
  const nur = f => Object.entries(fflate.unzipSync(new Uint8Array(zip), { filter: x => x.originalSize < 5e7 && f(x.name) })).map(([n, d]) => ({ name: n.split('/').pop(), daten: Buffer.from(d) }));
  const gaeb = nur(n => /\.x8[13]$/i.test(n));
  return gaeb.length ? gaeb : nur(n => /\.pdf$/i.test(n) && /(?:^|[\/_ -])LV(?=[_ .-])|leistungsverz|leistungsbeschr/i.test(n));
}

// Die Preis-Formblätter des Auftraggebers: 221 als ausfüllbares PDF, 223 als RTF mit eingetragenen Positionen
export function formulare(zip) {
  const eins = re => { const e = Object.values(fflate.unzipSync(new Uint8Array(zip), { filter: x => x.originalSize < 2e7 && re.test(x.name) }))[0]; return e && Buffer.from(e).toString('base64'); };
  return { f221: eins(/221[^/]*\.pdf$/i), f223: eins(/223[^/]*\.rtf$/i) };
}
