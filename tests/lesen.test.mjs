// Aufruf: node --test tests/lesen.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import '../filter.js';
import '../lesen.js';
import { pruefeWebseite } from '../werkzeuge/webseite-pruefen.mjs';
const L = globalThis.Lesen, V = globalThis.VergabeFilter, jetzt = new Date('2026-12-25T12:00:00Z');

test('Fristen', () => {
  const f = s => L.fristAusText(s, jetzt);
  assert.equal(f('o) Ablauf der Angebotsfrist\n\nam:\n06.01.2027\num:\n15:00 Uhr\nAblauf der Bindefrist am:\n17.03.2027').frist, '2027-01-06T15:00:00+01:00');
  assert.equal(f('Frist für den Eingang der Angebote: 01.07.2027, 10:00 Uhr; Bindefrist: 01.08.2027').frist, '2027-07-01T10:00:00+02:00');
  assert.equal(f('Eingang der Anträge auf Teilnahme: 14.12.2026, 10:00 Uhr\nFrist für den Eingang der Angebote: 25.01.2027, 10:00 Uhr').frist, '2026-12-14T10:00:00+01:00');
  assert.equal(f('Abgabefrist: 12.01.2027').art, 'ohneZeit');
  assert.equal(f('Ablauf der Bindefrist: 12.01.2027').frist, undefined);
});
test('Positionen aus LV-Text', () => {
  const r = L.positionen('01. Fenster\n01.01 Kunststofffenster\n01.01.0010 Kunststofffenster zweiflüglig\nBreite 1800 mm, Höhe 1500 mm\n24,000 St ........ ........\n01.01.0020 Fensterbank innen 58,000 m\nTiefe 250 mm\n58,000 m\n1.200 mm breit\n01.01.0030 Haustür 2 Stück\nStand 12.01.2027\n01.01.0040 Fenster klein\n4 St\n6 St');
  assert.deepEqual(r.pos.map(p => [p.oz, p.qty, p.unit, !!p.mehr]), [['01.01.0010', '24', 'Stk', false], ['01.01.0020', '58', 'm', false], ['01.01.0030', '2', 'Stk', false], ['01.01.0040', '6', 'Stk', true]]);
  assert.equal(r.ohne, 1);
});
test('Positionen aus der Kurzbeschreibung', () => {
  const p = globalThis.Lesen.umfang('Umfang der Leistung:\nFenster,1-fl, Kiefer, bis 1260/2220mm: 34 St\nTrennwand, Breite bis 4000 mm\nHöhe 2650 mm: 2 St\nca. 60 qm Anstrich\nnur Text ohne Menge\n3 St. Aluminium-Außentür;1.200 Stück Dübel');
  assert.deepEqual(p.map(x => [x.qty, x.unit, x.text]), [['34', 'Stk', 'Fenster,1-fl, Kiefer, bis 1260/2220mm'], ['2', 'Stk', 'Trennwand, Breite bis 4000 mm Höhe 2650 mm'], ['60', 'm²', 'Anstrich'], ['3', 'Stk', 'Aluminium-Außentür'], ['1200', 'Stk', 'Dübel']]);
});
test('Stückzahlen und Arten', () => {
  assert.deepEqual(V.mengen('15 Stück Holzfenster demontieren\n12 Stück Kunststoff-Fenster liefern\nFenster,1-fl, bis 1260/2220mm: 34 St\nFensterbank, innen: 34 St\nAußentür, Metall-Blech,1-flg,1545/2685 mm: 3 St'), { fenster: 46, tuer: 3 });
  assert.deepEqual(V.arten({ titel: 'Fassadenarbeiten', text: '12 Stück Kunststoff-Fenster' }), ['fenster']);
  assert.deepEqual(V.arten({ titel: 'Alu-Glastüren', cpv: ['45421131'] }), ['tuer']);
  assert.deepEqual(V.arten({ titel: 'Dacharbeiten', text: 'am Fenster' }), ['neben']);
});
test('Webseite prüfen', async t => {
  let detail = 0;
  const s = createServer((q, r) => {
    const h = x => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(x); };
    if (q.url === '/robots.txt') { r.setHeader('content-type', 'text/plain'); return r.end('User-agent: BadBot\nDisallow: /\n\nUser-agent: *\nCrawl-delay: 0.01\nDisallow: /geheim/'); }
    if (q.url === '/liste') return h('<nav><a href="/ausschreibung/nav">Ausschreibung Fenster Navigation</a></nav><h3>Los 5 Fensterbau Schule</h3><p>Angebotsfrist: 20.01.2027, 10:00 Uhr</p><a href="/vergabe/1.pdf">Download</a><h3>Tiefbau</h3><a href="/ausschreibung/2">Ausschreibung Kanalbau Hauptstraße</a><p>in neuem Fenster öffnen</p><a href="/ausschreibung/3">Ausschreibung Sanierung Kita Nord</a><a href="/geheim/ausschreibung">Ausschreibung Fenster intern</a><h3>Fenster alt</h3><p>Angebotsfrist: 01.12.2026, 10:00 Uhr</p><a href="/vergabe/4">Unterlagen</a>');
    if (q.url === '/ausschreibung/3') { detail++; return h('<p>Lieferung von 20 Stück Holzfenstern</p><p>Abgabefrist: 15.01.2027, 09:00 Uhr</p>'); }
    if (q.url === '/feed') { r.setHeader('content-type', 'application/rss+xml'); return r.end('<?xml version="1.0"?><rss><channel><item><title><![CDATA[Fenstertausch Rathaus]]></title><link>https://example.org/a</link><description>Angebotsfrist: 19.01.2027, 11:00 Uhr</description></item></channel></rss>'); }
    if (q.url === '/zu') { r.statusCode = 403; return r.end(); }
    h('<p>nichts</p>');
  }).listen(0, '127.0.0.1');
  await new Promise(f => s.once('listening', f)); t.after(() => s.close());
  const u = p => ({ name: 'Test', url: `http://127.0.0.1:${s.address().port}${p}` });
  const a = await pruefeWebseite(u('/liste'), {}, jetzt);
  assert.deepEqual(a.treffer.map(x => [x.titel, x.frist]), [['Los 5 Fensterbau Schule', '2027-01-20T10:00:00+01:00'], ['Ausschreibung Sanierung Kita Nord', '2027-01-15T09:00:00+01:00'], ['Ausschreibung Fenster intern', undefined]]);
  const b = await pruefeWebseite(u('/liste'), a.bekannt, jetzt);
  assert.equal(b.treffer.length, 3); assert.equal(detail, 1);
  assert.equal((await pruefeWebseite(u('/feed'), {}, jetzt)).treffer[0].frist, '2027-01-19T11:00:00+01:00');
  await assert.rejects(pruefeWebseite(u('/geheim/x'), {}, jetzt), /robots/);
  await assert.rejects(pruefeWebseite(u('/zu'), {}, jetzt), /lehnt automatische/);
});

test('Türarten: nur Haustüren bekommen den Haustürpreis', () => {
  const a = (t, e) => { const r = L.leistung(t, e); return [r.typ, r.kl, r.was].filter(Boolean).join(' '); };
  assert.equal(a('Stahltüre T 30 - 1, RS, 940/1970, UZ, WD 205 mm. Liefern und Montage einer Stahl-Feuerschutztüre T30-1 RS'), 'brandtuer 30');
  assert.equal(a('Stahltür T90-1, 1010/2135. Fenster in der Nähe'), 'brandtuer 90');
  assert.equal(a('Stahltüre T 30 - 2, RS, 1800/2100'), 'eigen');
  assert.equal(a('Alu-Innentür T30-1 RS mit Verglasung'), 'eigen');
  assert.equal(a('Alu-Innentür, 1010/2135'), 'eigen');
  assert.equal(a('Holz-Innentür, 885/2135. Zarge: Stahl-Umfassungszarge'), 'innentuer');
  assert.equal(a('Stahltür, 1010/2010'), 'stahltuer');
  assert.equal(a('Haustür aus Aluminium, Breite 1100 mm'), 'tuer');
  assert.equal(a('Tür, 1010/2010'), 'eigen');
  assert.equal(a('Türschließer für Haustür'), 'eigen');
  assert.equal(a('Baustelleneinrichtung. Einrichten für den Einbau der Türen', 'psch'), 'eigen');
  assert.equal(a('Demontage Holztür mit Stahlzarge'), 'demontage tuer');
  assert.equal(a('Demontage der vorhandenen Fenster einschließlich Entsorgung.'), 'demontage');
  assert.equal(a('Kunststofffenster zweiflüglig, einschließlich Demontage der alten Fenster'), 'fenster');
  assert.equal(a('Außenfensterbank Aluminium'), 'eigen');
  assert.equal(a('Fensterbank, innen'), 'bank');
  assert.equal(a('Schraubanschlüsse Garnitur M12'), 'eigen');
  assert.equal(a('Wiedereinbau Fensterbank'), 'eigen');
  assert.equal(a('Putzabschlussprofil an Fensterbankanschluss'), 'eigen');
  assert.equal(a('Außentür 4-teilig mit Seitenteilen, Alu/Glas, ausbauen'), 'eigen');
  assert.equal(a('Kunststofffenster Bestand 2- teilig komplett abbrechen, EG'), 'demontage');
  assert.equal(a('Innentür 1-flg. m. Zarge, Stahlblech, ausbauen. Innentür 1-flg. mit Türzarge ausbauen'), 'demontage tuer');
  assert.equal(a('Türzargen anpassen. Anpassen der Türzarge an Fußbodenhöhe.'), 'eigen');
});

test('Unterlagen: nur die neueste Version, nur erlaubte Plattform', async () => {
  const { neuesteVersion, kannHolen } = await import('../werkzeuge/unterlagen-holen.mjs');
  const z = (v, o) => `<tr><td>${v}</td><td><span>17.12.2026 12:57</span></td><td><a data-oid="1-SpecificationVersion-${o}"></a></td></tr>`;
  assert.deepEqual(neuesteVersion(z(1, 'a') + z(10, 'c') + z(2, 'b')), { oid: '1-SpecificationVersion-c', version: 10, datum: '17.12.2026 12:57' });
  assert.equal(neuesteVersion('<table></table>'), undefined);
  assert.equal(kannHolen('https://www.sachsen-vergabe.de/NetServer/PublicationControllerServlet?function=Detail'), true);
  for (const u of ['https://www.evergabe.de/unterlagen/1', 'https://www.sachsen-vergabe.de.example.com/NetServer/', 'http://127.0.0.1/NetServer/', 'kein link']) assert.equal(kannHolen(u), false);
});
