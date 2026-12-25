// Holt Bekanntmachungen vom Bekanntmachungsservice des Bundes und schreibt passende nach daten/ausschreibungen.js.
// Aufruf: node werkzeuge/ausschreibungen-holen.mjs [Tage zurück, Standard 45]
import { readFile, writeFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import '../orte.js';
import '../filter.js';
import '../lesen.js';

const API = 'https://oeffentlichevergabe.de/api/';
// Der Starter gibt einen eigenen Speicherort vor
const ZIEL = process.env.ZIEL || new URL('../daten/ausschreibungen.js', import.meta.url);
const { pruefe, REGIONEN } = globalThis.VergabeFilter, { kreis } = globalThis.Orte;
const jetzt = new Date();
const zurueck = Number(process.argv[2] ?? 45);
if (!(zurueck >= 1 && zurueck <= 120)) throw new Error('Tage bitte als Zahl zwischen 1 und 120 angeben');

async function hole(pfad) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(API + pfad, { signal: AbortSignal.timeout(60000) });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      if (i === 2) throw new Error(`${pfad}: ${e.message}`);
      await new Promise(f => setTimeout(f, 2000 * (i + 1)));
    }
  }
}
// Liest eine ZIP-Datei über ihr Inhaltsverzeichnis
function* entpacke(b) {
  const e = b.lastIndexOf(Buffer.from('504b0506', 'hex'));
  if (e < 0) throw new Error('Keine gültige ZIP-Datei');
  for (let i = 0, p = b.readUInt32LE(e + 16), n = b.readUInt16LE(e + 10); i < n; i++) {
    const art = b.readUInt16LE(p + 10), len = b.readUInt32LE(p + 20), o = b.readUInt32LE(p + 42);
    const start = o + 30 + b.readUInt16LE(o + 26) + b.readUInt16LE(o + 28), roh = b.subarray(start, start + len);
    yield art ? inflateRawSync(roh) : roh;
    p += 46 + b.readUInt16LE(p + 28) + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
}
async function parallel(liste, fn, n = 4) {
  const q = [...liste];
  await Promise.all(Array.from({ length: n }, async () => { while (q.length) await fn(q.shift()); }));
}
const VERFAHREN = { 'Open': 'Offenes Verfahren', 'Restricted': 'Nichtoffenes Verfahren', 'Public announcement': 'Öffentliche Ausschreibung' };

const verfahren = new Map(), beendet = new Map(), fehler = [];
let gelesen = 0;
await parallel(Array.from({ length: zurueck }, (_, i) => new Date(jetzt - (i + 1) * 864e5).toISOString().slice(0, 10)), async tag => {
  let zip;
  try { zip = await hole(`notice-exports?pubDay=${tag}&format=ocds.zip`); } catch (e) { fehler.push(e.message); return; }
  if (!zip?.length) return;
  for (const datei of entpacke(zip)) for (const r of JSON.parse(datei).releases ?? []) {
    gelesen++;
    const m = r.tag?.includes('tender') ? verfahren : r.tag?.some(t => /award|contract|cancel/i.test(t)) ? beendet : null;
    if (m && !(m.get(r.ocid)?.date > r.date)) m.set(r.ocid, r);
  }
});

// Gespeichert wird ganz Deutschland. Die Region wählt der Nutzer in der App, ohne neuen Abruf.
const treffer = [];
for (const r of verfahren.values()) {
  const t = r.tender ?? {};
  for (const los of t.lots ?? []) {
    // Mehrere Lose: nur die Vergabe des einzelnen Loses beendet dieses Los
    const ende = beendet.get(r.ocid);
    if (ende && ende.date > r.date && (ende.awards ?? []).some(a => !a.relatedLots || a.relatedLots.includes(los.id))) continue;
    const items = (t.items ?? []).filter(i => i.relatedLot === los.id);
    const cpv = [...new Set(items.flatMap(i => [i.classification, ...(i.additionalClassifications ?? [])]).map(c => c?.id).filter(c => /^\d{8}$/.test(c)))];
    const nuts = [...new Set(items.map(i => i.deliveryAddress?.region).filter(Boolean))];
    const k = r.buyer?.address ?? {};
    const x = {
      id: `${r.ocid}/${los.id}`, notiz: r.id, los: los.id,
      titel: !los.title || los.title === t.title || t.title.includes(los.title) ? t.title : los.title.includes(t.title) ? los.title : `${t.title}: ${los.title}`,
      ag: r.buyer?.name ?? 'Auftraggeber nicht genannt', adresse: k.streetAddress,
      ort: [k.postalCode, k.locality].filter(Boolean).join(' '),
      ausfuehrung: items.map(i => i.deliveryAddress?.locality).find(Boolean),
      nuts: nuts.length ? nuts : [k.region].filter(Boolean), cpv,
      verfahren: VERFAHREN[t.procurementMethodDetails] ?? 'Verfahren mit Vorauswahl oder Verhandlung',
      text: los.description ?? t.description ?? '',
      // Schätzwert des Auftraggebers. Der Gesamtwert gilt nur, wenn es nicht mehrere Lose gibt.
      wert: (los.value ?? (t.lots.length === 1 ? t.value : null))?.amount || undefined,
      url: (t.documents ?? []).find(d => !d.relatedLots || d.relatedLots.includes(los.id))?.url
    };
    if (!x.nuts.some(n => REGIONEN[n])) {
      const p = [...items.map(i => `${i.deliveryAddress?.postalCode ?? ''} ${i.deliveryAddress?.locality ?? ''}`).join(' ').matchAll(/\b\d{5}\b/g)].map(m => kreis(m[0])).find(Boolean);
      if (p) x.nuts = [p];
      // Nur wenn der Sitz des Auftraggebers zur groben Angabe passt
      else { const a = kreis(k.postalCode); if (a && x.nuts.every(n => a.startsWith(n))) { x.nuts = [a]; x.ortAg = true; } }
    }
    if (x.nuts.every(n => n.startsWith('DE')) && pruefe(x, [], jetzt).punkte > 0) treffer.push(x);
  }
}

// Die Abgabefrist steht nur in der ausführlichen XML-Fassung. Eine veröffentlichte Fassung ändert sich nicht mehr, deshalb reicht ein Abruf je Fassung.
const MERK = process.env.MERK;
let alt = {}; if (MERK) try { alt = JSON.parse(await readFile(MERK, 'utf8')); } catch { /* erster Abruf */ }
const fristen = {};
await parallel(new Set(treffer.map(t => t.notiz)), async id => {
  if (alt[id]) { fristen[id] = alt[id]; return; }
  try {
    const xml = (await hole(`notices/${id}?format=eforms`))?.toString() ?? '', f = {};
    for (const s of xml.split('<cac:ProcurementProjectLot>').slice(1)) {
      const frist = tag => {
        const p = new RegExp(`<cac:${tag}>(.*?)</cac:${tag}>`, 's').exec(s)?.[1];
        const d = /<cbc:EndDate>(\d{4}-\d\d-\d\d)/.exec(p ?? '')?.[1], z = /<cbc:EndTime>([^<]+)/.exec(p ?? '')?.[1];
        return d && `${d}T${z ?? '00:00:00+01:00'}`;
      };
      const a = frist('TenderSubmissionDeadlinePeriod'), b = a ? null : frist('ParticipationRequestReceptionPeriod'), los = /^\s*<cbc:ID[^>]*>([^<]+)</.exec(s)?.[1];
      if (los && (a || b)) f[los] = a ? { frist: a } : { frist: b, teilnahme: true };
    }
    if (xml) fristen[id] = f;
  } catch (e) { fehler.push(e.message); }
}, 6);
if (MERK) await writeFile(MERK, JSON.stringify(fristen));
for (const t of treffer) {
  Object.assign(t, fristen[t.notiz]?.[t.los]);
  if (!t.frist) { const f = globalThis.Lesen.fristAusText(t.text, jetzt); if (f.frist) { t.frist = f.frist; t.fristText = f.art; if (f.teilnahme) t.teilnahme = true; } }
  t.nummer = globalThis.Lesen.nummer(t.text);
  // Die Verzeichnis-Links von evergabe.de sind in den Daten defekt, der richtige Link steht im Text
  if (/evergabe\.de\/auftraege\/suche/.test(t.url ?? '')) t.url = /https:\/\/www\.evergabe\.de\/unterlagen\/[\w-]+/.exec(t.text)?.[0];
  t.aufgehoben = /aufgehoben wurde/.test(t.text);
  if (t.text.length > 4000) {
    // Steht der Fensterbezug erst weiter hinten, bleibt diese Stelle erhalten
    const ganz = t.text, i = ganz.slice(4000).search(globalThis.VergabeFilter.WORT);
    t.text = ganz.slice(0, 4000) + ' …';
    if (i >= 0 && !globalThis.VergabeFilter.WORT.test(t.text)) t.text += '\n' + ganz.slice(4000 + Math.max(0, i - 150), 4000 + i + 150) + ' …';
  }
  delete t.notiz; delete t.los;
}

if (!gelesen) throw new Error('Keine Bekanntmachung gelesen, alte Datei bleibt unverändert. ' + (fehler[0] ?? ''));
const liste = treffer.filter(t => !t.aufgehoben && (!t.frist || new Date(t.frist) > jetzt)).sort((a, b) => a.id < b.id ? -1 : 1);
await writeFile(ZIEL, '// Automatisch erzeugt von werkzeuge/ausschreibungen-holen.mjs. Quelle: oeffentlichevergabe.de\nwindow.AUSSCHREIBUNGEN = '
  + JSON.stringify({ stand: jetzt.toISOString(), gelesen, tage: zurueck, luecken: fehler.length, liste }, null, 1) + ';\n');
console.log(`${gelesen} Bekanntmachungen gelesen, ${liste.length} offene Lose mit Fensterbau in Deutschland gespeichert.`);
if (fehler.length) console.log(`${fehler.length} Abrufe fehlgeschlagen, die Liste kann Lücken haben:\n` + fehler.join('\n'));
