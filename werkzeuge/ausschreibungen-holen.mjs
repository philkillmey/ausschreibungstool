// Holt Bekanntmachungen vom Bekanntmachungsservice des Bundes und schreibt passende nach daten/ausschreibungen.js.
// Aufruf: node werkzeuge/ausschreibungen-holen.mjs [Tage zurück, Standard 45]
import { writeFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import '../filter.js';

const API = 'https://oeffentlichevergabe.de/api/';
const ZIEL = new URL('../daten/ausschreibungen.js', import.meta.url);
const { pruefe, REGIONEN } = globalThis.VergabeFilter;
const ALLE = Object.keys(REGIONEN), jetzt = new Date();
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

// Welche PLZ in welchem Landkreis liegt, lernt das Skript aus den Adressen aller Bekanntmachungen
const plz = {};
for (const m of [verfahren, beendet]) for (const r of m.values())
  for (const a of [...(r.parties ?? []).map(p => p.address), ...(r.tender?.items ?? []).map(i => i.deliveryAddress)])
    if (/^\d{5}$/.test(a?.postalCode) && REGIONEN[a.region]) (plz[a.postalCode] ??= {})[a.region] = (plz[a.postalCode][a.region] ?? 0) + 1;
const kreis = p => Object.entries(plz[p] ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0];
// Deutsche Ortszeit in ISO, Sommerzeit berücksichtigt
function ortszeit(tag, zeit) {
  const [d, m, y] = tag.split('.'), roh = `${y}-${m}-${d}T${zeit}:00`;
  const std = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', timeZoneName: 'longOffset' }).format(new Date(roh + 'Z')).match(/[+-]\d\d:\d\d/)?.[0] ?? '+01:00';
  return roh + std;
}
function fristAusText(s) {
  // Trifft "Angebotsfrist: 06.01.2027, 15:00 Uhr" und die mehrzeilige Form "Ablauf der Angebotsfrist / am: / 06.01.2027 / um: / 15:00"
  const suche = start => [...new Set([...s.matchAll(new RegExp(start + String.raw`(?:(?!Bindefrist|Eröffnung)[^\d]){0,60}?(\d\d\.\d\d\.\d{4})[^\d]{1,12}(\d\d:\d\d)`, 'g'))].map(m => ortszeit(m[1], m[2])))].sort();
  // Bei zweistufigen Verfahren zählt zuerst die Frist für den Teilnahmeantrag
  const antrag = suche('(?:Eingang der Anträge auf Teilnahme|Teilnahmefrist)'), e = antrag.length ? antrag : suche('(?:Eingang der Angebote|Angebotsfrist)');
  return { frist: e.find(x => new Date(x) > jetzt) ?? e.at(-1), mehrere: e.length > 1, teilnahme: antrag.length > 0 };
}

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
      url: (t.documents ?? []).find(d => !d.relatedLots || d.relatedLots.includes(los.id))?.url
    };
    if (x.nuts.every(n => n === 'DED')) {
      const p = /\b\d{5}\b/.exec(items.map(i => i.deliveryAddress?.locality).join(' '))?.[0];
      if (kreis(p)) x.nuts = [kreis(p)];
    }
    if (x.nuts.some(n => n.startsWith('DED')) && pruefe(x, ALLE, jetzt).pro.some(p => !Object.values(REGIONEN).includes(p))) treffer.push(x);
  }
}

// Die Abgabefrist steht nur in der ausführlichen XML-Fassung
const xml = new Map();
await parallel(new Set(treffer.map(t => t.notiz)), async id => {
  try { xml.set(id, (await hole(`notices/${id}?format=eforms`))?.toString() ?? ''); } catch (e) { fehler.push(e.message); }
});
for (const t of treffer) {
  const lose = (xml.get(t.notiz) ?? '').split('<cac:ProcurementProjectLot>').slice(1);
  const s = lose.find(l => new RegExp(`^\\s*<cbc:ID[^>]*>${t.los}<`).test(l)) ?? '';
  const frist = tag => {
    const p = new RegExp(`<cac:${tag}>(.*?)</cac:${tag}>`, 's').exec(s)?.[1];
    const d = /<cbc:EndDate>(\d{4}-\d\d-\d\d)/.exec(p ?? '')?.[1], z = /<cbc:EndTime>([^<]+)/.exec(p ?? '')?.[1];
    return d && `${d}T${z ?? '00:00:00+01:00'}`;
  };
  t.frist = frist('TenderSubmissionDeadlinePeriod');
  if (!t.frist) { t.frist = frist('ParticipationRequestReceptionPeriod'); if (t.frist) t.teilnahme = true; }
  if (!t.frist) { const f = fristAusText(t.text); if (f.frist) { t.frist = f.frist; t.fristText = f.mehrere ? 'mehrere' : 'text'; if (f.teilnahme) t.teilnahme = true; } }
  t.nummer = /(?:Vergabenummer|Vergabenr\.?|Vergabe-Nr\.?):\s*([^\s;]+)/.exec(t.text)?.[1];
  // Die Verzeichnis-Links von evergabe.de sind in den Daten defekt, der richtige Link steht im Text
  if (/evergabe\.de\/auftraege\/suche/.test(t.url ?? '')) t.url = /https:\/\/www\.evergabe\.de\/unterlagen\/[\w-]+/.exec(t.text)?.[0];
  t.aufgehoben = /aufgehoben wurde/.test(t.text);
  if (t.text.length > 4000) t.text = t.text.slice(0, 4000) + ' …';
  delete t.notiz; delete t.los;
}

if (!gelesen) throw new Error('Keine Bekanntmachung gelesen, alte Datei bleibt unverändert. ' + (fehler[0] ?? ''));
const liste = treffer.filter(t => !t.aufgehoben && (!t.frist || new Date(t.frist) > jetzt)).sort((a, b) => a.id < b.id ? -1 : 1);
await writeFile(ZIEL, '// Automatisch erzeugt von werkzeuge/ausschreibungen-holen.mjs. Quelle: oeffentlichevergabe.de\nwindow.AUSSCHREIBUNGEN = '
  + JSON.stringify({ stand: jetzt.toISOString(), gelesen, tage: zurueck, luecken: fehler.length, liste }, null, 1) + ';\n');
console.log(`${gelesen} Bekanntmachungen gelesen, ${liste.length} offene Lose mit Fensterbau in Sachsen gespeichert.`);
if (fehler.length) console.log(`${fehler.length} Abrufe fehlgeschlagen, die Liste kann Lücken haben:\n` + fehler.join('\n'));
