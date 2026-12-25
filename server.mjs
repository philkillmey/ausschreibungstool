// Lokaler Starter: zeigt das Tool im Browser und prüft regelmäßig alle Quellen.
// Läuft nur auf diesem Rechner. Aufruf: node server.mjs
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { pruefeWebseite } from './werkzeuge/webseite-pruefen.mjs';
import { holeUnterlagen, formulare } from './werkzeuge/unterlagen-holen.mjs';

const ORDNER = path.dirname(fileURLToPath(import.meta.url)), LOKAL = process.env.DATEN || path.join(ORDNER, 'daten', 'lokal');
const PORT = Number(process.env.PORT ?? 4173), STUNDEN = 6;
const TYP = { '.html': 'text/html', '.js': 'text/javascript', '.csv': 'text/csv' };
const DATEIEN = /^\/(?:index\.html|(?:orte|filter|lesen|preise|formblatt)\.js|lib\/[\w.-]+\.js|daten\/[\w-]+\.csv)$/;
await mkdir(LOKAL, { recursive: true });
const pfad = n => path.join(LOKAL, n);
const liesJson = async (n, sonst) => { try { return JSON.parse(await readFile(pfad(n), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return sonst; throw new Error(`${pfad(n)} ist beschädigt: ${e.message}`); } };
// Erst daneben schreiben, dann umbenennen: ein Abbruch zerstört keine Daten
let kette = Promise.resolve();
const schreib = (n, d) => kette = kette.catch(() => {}).then(async () => { await writeFile(pfad(n + '.neu'), JSON.stringify(d, null, 1)); await rename(pfad(n + '.neu'), pfad(n)); });

const Z = await liesJson('quellen.json', { bund: {}, quellen: [{ id: 'dresden', url: 'https://www.dresden.de/de/rathaus/ausschreibungen/vergaben.php', name: 'Landeshauptstadt Dresden', treffer: [] }] });
const bekannt = await liesJson('gelesen.json', {});
let laeuft = false, firma = await liesJson('firma.json', null);

function holeBund() {
  return new Promise(f => {
    const k = spawn(process.execPath, [path.join(ORDNER, 'werkzeuge', 'ausschreibungen-holen.mjs'), '45'], { env: { ...process.env, ZIEL: pfad('ausschreibungen.js'), MERK: pfad('fristen.json') } });
    let aus = ''; k.stdout.on('data', d => aus += d); k.stderr.on('data', d => aus += d);
    k.on('error', e => f(e.message));
    k.on('close', c => f(c ? 'Abruf fehlgeschlagen. Ist der Rechner online?' + (console.error(aus), '') : null));
  });
}
async function pruefe(q) {
  try {
    const r = await pruefeWebseite(q, bekannt[q.id]);
    Object.assign(q, { stand: new Date().toISOString(), fehler: null, hinweis: r.hinweis, links: r.links, treffer: r.treffer });
    bekannt[q.id] = r.bekannt;
  } catch (e) { Object.assign(q, { versuch: new Date().toISOString(), fehler: /fetch failed|timeout|aborted/i.test(e.message) ? 'Seite nicht erreichbar. Bitte Adresse und Internetverbindung prüfen.' : e.message }); }
}
async function allesPruefen(nur) {
  if (laeuft) return;
  laeuft = true;
  try {
    const jobs = (nur ? [nur] : [...Z.quellen]).map(pruefe);
    if (!nur) jobs.push(holeBund().then(f => { Z.bund = { stand: f ? Z.bund.stand : new Date().toISOString(), fehler: f }; }));
    await Promise.all(jobs);
    if (!nur) Z.zuletzt = new Date().toISOString();
    for (const k of Object.keys(bekannt)) if (!Z.quellen.some(q => q.id === k)) delete bekannt[k];
    await schreib('quellen.json', Z); await schreib('gelesen.json', bekannt);
  } catch (e) { console.error(e); } finally { laeuft = false; }
}
const faellig = () => { if (!Z.zuletzt || Date.now() - new Date(Z.zuletzt) > STUNDEN * 36e5) allesPruefen(); };

const status = () => ({ laeuft, stunden: STUNDEN, bund: Z.bund, zuletzt: Z.zuletzt, quellen: Z.quellen.map(({ treffer, ...q }) => ({ ...q, treffer: treffer?.length ?? 0 })) });
async function koerper(req, max = 1e4) { let s = ''; for await (const t of req) { s += t; if (s.length > max) throw new Error('Anfrage zu groß'); } return JSON.parse(s || '{}'); }

const server = createServer(async (req, res) => {
  const antwort = (code, d, typ = 'application/json') => { res.writeHead(code, { 'content-type': typ + '; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(typ === 'application/json' ? JSON.stringify(d) : d); };
  try {
    // Nur Aufrufe vom eigenen Rechner und aus dem Tool selbst, keine fremden Webseiten
    const port = server.address().port, host = [`localhost:${port}`, `127.0.0.1:${port}`];
    if (!host.includes(req.headers.host) || (req.headers.origin && !host.some(h => req.headers.origin === 'http://' + h))) return antwort(403, { fehler: 'Nicht erlaubt' });
    const weg = new URL(req.url, 'http://localhost').pathname;
    if (weg === '/api/status' && req.method === 'GET') return antwort(200, status());
    if (req.method === 'POST') {
      if (!/^application\/json/.test(req.headers['content-type'] ?? '')) return antwort(415, { fehler: 'Falsches Format' });
      const d = await koerper(req, weg === '/api/firma' ? 6e6 : 1e4);
      if (weg === '/api/firma') {
        const obj = x => x && typeof x === 'object' && !Array.isArray(x);
        if (!obj(d.p) || !obj(d.own) || !obj(d.fi) || !Array.isArray(d.kat) || !Number.isFinite(d.stand)) return antwort(400, { fehler: 'Firmendaten unvollständig' });
        firma = { stand: d.stand, p: d.p, own: d.own, kat: d.kat, fi: d.fi, mehr: obj(d.mehr) ? d.mehr : undefined }; await schreib('firma.json', firma); return antwort(200, { ok: true });
      }
      if (weg === '/api/unterlagen') {
        let u; try { u = await holeUnterlagen(String(d.url)); } catch (e) { return antwort(502, { fehler: /fetch failed|timeout|aborted/i.test(e.message) ? 'Die Plattform ist gerade nicht erreichbar. Bitte später noch einmal versuchen.' : e.message }); }
        const name = String(d.name || 'Ausschreibung').replace(/[^\wäöüÄÖÜß -]+/g, ' ').trim().slice(0, 80) + ` Version ${u.version}.zip`;
        await mkdir(pfad('unterlagen'), { recursive: true }); await writeFile(path.join(pfad('unterlagen'), name), u.zip);
        return antwort(200, { version: u.version, datum: u.datum, ablage: 'daten/lokal/unterlagen/' + name, dateien: u.lv.map(f => ({ name: f.name, daten: f.daten.toString('base64') })) });
      }
      if (weg === '/api/formulare') {
        const n = path.basename(String(d.datei ?? '')); if (!/\.zip$/.test(n)) return antwort(400, { fehler: 'Unbekannte Datei' });
        let z; try { z = await readFile(path.join(pfad('unterlagen'), n)); } catch { return antwort(404, { fehler: 'Unterlagen nicht gefunden' }); }
        return antwort(200, formulare(z));
      }
      if (weg === '/api/pruefen') { allesPruefen(); return antwort(200, status()); }
      if (weg === '/api/quelle') {
        let u; try { u = new URL(/^https?:\/\//i.test(d.url) ? d.url : 'https://' + d.url); } catch { return antwort(400, { fehler: 'Das ist keine gültige Adresse.' }); }
        if (!/^https?:$/.test(u.protocol) || u.username) return antwort(400, { fehler: 'Das ist keine gültige Adresse.' });
        if (Z.quellen.some(q => q.url === u.href)) return antwort(400, { fehler: 'Diese Webseite ist schon eingetragen.' });
        const q = { id: Date.now().toString(36), url: u.href, name: String(d.name || u.hostname.replace(/^www\./, '')).slice(0, 100), treffer: [] };
        Z.quellen.push(q); await schreib('quellen.json', Z); allesPruefen(q);
        return antwort(200, status());
      }
      if (weg === '/api/quelle-weg') { Z.quellen = Z.quellen.filter(q => q.id !== d.id); await schreib('quellen.json', Z); return antwort(200, status()); }
    }
    if (req.method !== 'GET') return antwort(405, { fehler: 'Nicht möglich' });
    if (weg === '/daten/ausschreibungen.js') {
      let s; try { s = await readFile(pfad('ausschreibungen.js'), 'utf8'); } catch { s = await readFile(path.join(ORDNER, 'daten', 'ausschreibungen.js'), 'utf8'); }
      return antwort(200, `${s}\nwindow.SERVER=true;window.FIRMA=${JSON.stringify(firma)};window.WEBFUNDE=${JSON.stringify(Z.quellen.flatMap(q => q.treffer ?? []))};`, 'text/javascript');
    }
    const datei = weg === '/' ? '/index.html' : weg;
    if (!DATEIEN.test(datei)) return antwort(404, { fehler: 'Nicht gefunden' });
    antwort(200, await readFile(path.join(ORDNER, datei)), TYP[path.extname(datei)] ?? 'text/plain');
  } catch (e) { console.error(e); if (!res.headersSent) antwort(500, { fehler: 'Interner Fehler: ' + e.message }); }
});
const oeffne = () => { if (process.env.KEIN_BROWSER) return; const u = `http://localhost:${PORT}`, [b, a] = process.platform === 'darwin' ? ['open', [u]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', u]] : ['xdg-open', [u]]; spawn(b, a, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); };
server.on('error', e => { if (e.code === 'EADDRINUSE') { console.log('Das Tool läuft schon. Ich öffne es im Browser.'); oeffne(); } else throw e; });
server.listen(PORT, '127.0.0.1', () => {
  console.log(`\nDas Ausschreibungstool läuft: http://localhost:${PORT}\nDieses Fenster offen lassen. Alle ${STUNDEN} Stunden werden die Quellen geprüft.\nBeenden: Fenster schließen.\n`);
  oeffne(); if (!process.env.KEIN_ABRUF) { faellig(); setInterval(faellig, 10 * 6e4); }
});
