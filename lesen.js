// Liest Fristen, Vergabenummern und Positionen aus Texten.
// Gemeinsam benutzt von der App, dem Abruf und der Webseiten-Prüfung.
globalThis.Lesen = (() => {
  // Deutsche Ortszeit in ISO, Sommerzeit berücksichtigt
  function ortszeit(tag, zeit) {
    const [d, m, y] = tag.split('.'), roh = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${zeit.padStart(5, '0')}:00`;
    const z = new Date(roh + 'Z');
    if (isNaN(z)) return null;
    const std = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', timeZoneName: 'longOffset' }).format(z).match(/[+-]\d\d:\d\d/)?.[0] ?? '+01:00';
    return roh + std;
  }
  const FRIST = '(?:Eingang der Angebote|Angebotsfrist|Abgabefrist|Einreichungsfrist|Einreichungstermin|Angebotsabgabe|Submissionstermin|Submission)';
  const ANTRAG = '(?:Eingang der Anträge auf Teilnahme|Teilnahmefrist)';
  function fristAusText(s, jetzt = new Date()) {
    // Trifft "Angebotsfrist: 06.01.2027, 15:00 Uhr" und die mehrzeilige Form "Ablauf der Angebotsfrist / am: / 06.01.2027 / um: / 15:00"
    const suche = (start, ende) => [...new Set([...s.matchAll(new RegExp(start + String.raw`(?:(?!Bindefrist|Eröffnung)[^\d]){0,60}?(\d\d?\.\d\d?\.\d{4})` + ende, 'gi'))]
      .map(m => ortszeit(m[1], m[2] ?? '23:59')).filter(Boolean))].sort();
    const UHR = String.raw`[^\d]{1,14}(\d\d?:\d\d)`;
    // Bei zweistufigen Verfahren zählt zuerst die Frist für den Teilnahmeantrag
    const antrag = suche(ANTRAG, UHR);
    let e = antrag.length ? antrag : suche(FRIST, UHR), ohneZeit = false;
    if (!e.length) { e = suche(FRIST, ''); ohneZeit = e.length > 0; }
    const frist = e.find(x => new Date(x) > jetzt) ?? e.at(-1);
    return { frist, art: !frist ? undefined : e.length > 1 ? 'mehrere' : ohneZeit ? 'ohneZeit' : 'text', teilnahme: antrag.length > 0 };
  }
  const nummer = s => /(?:Vergabenummer|Vergabenr\.?|Vergabe-Nr\.?)\s*:?\s*([\w./-]*\d[\w./-]*)/i.exec(s)?.[1];
  // "in neuem Fenster öffnen" ist kein Fensterbau
  const sauber = s => s.replace(/\(?(?:öffnet\s+)?(?:in\s+)?(?:einem\s+|ein\s+)?neue[mns]?\s+(?:Browser-?)?Fenster(?:\s+öffnen|\s+geöffnet)?\)?|Fenster\s+schließen/gi, ' ');

  const EINHEIT = 'Stück|Stck|Stk|St|m²|m2|m³|m3|lfdm|lfm|m|psch|pausch\\.?|pauschal|Psch|h|Std|kg|t';
  const norm = e => { const x = (e ?? '').toLowerCase().replace(/\.$/, ''); return /^(st|stk|stck|stück|stuck|stk\.|pcs)$/.test(x) ? 'Stk' : /^(m|lfm|lfdm)$/.test(x) ? 'm' : x === 'm2' ? 'm²' : x === 'm3' ? 'm³' : /^(psch|pausch|pauschal)/.test(x) ? 'psch' : x; };
  const MENGE = new RegExp(`^(?:Menge\\s*:?\\s*)?(\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+(?:,\\d+)?)\\s*(${EINHEIT})(?=$|[\\s.…_])[\\s.…_€]*(?:(?:EP|GP|E\\.P\\.|EUR|€|x|\\.|…|_|,|\\d|\\s)*)$`, 'i');
  const ENDE = new RegExp(`\\s(\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+(?:,\\d+)?)\\s*(Stück|Stck|Stk|St)\\b[\\s.…_€]*$`, 'i');
  const zahl = s => s.replace(/\./g, '').replace(/,0+$/, '');

  // Sucht in einem Leistungsverzeichnis Ordnungszahl, Text und Menge.
  // Abschnitte ohne Menge sind meist Überschriften und werden gezählt, nicht verschwiegen.
  function positionen(text) {
    const pos = []; let p = null, ohne = 0;
    const fertig = () => {
      if (!p) return;
      const m = p.mengen;
      if (m.length) {
        const versch = new Set(m.map(x => x.join(' '))).size > 1, [q, e] = m.at(-1);
        pos.push({ oz: p.oz, qty: zahl(q), text: p.zeilen.join(' ').replace(/\s+/g, ' ').trim(), o: {}, unit: norm(e), ...(versch ? { mehr: true } : {}) });
      } else ohne++;
      p = null;
    };
    for (const roh of text.split('\n')) {
      const z = roh.trim();
      if (!z) continue;
      const k = /^(\d{1,3}(?:\.\d{1,4}){1,4})\.?\s+(\S.*)$/.exec(z);
      if (k && !/^\d\d?\.\d\d?\.(?:19|20)\d\d$/.test(k[1]) && !new RegExp(`^(?:mm|cm|€|EUR|Uhr|${EINHEIT})(?=$|[\\s.,;])`, 'i').test(k[2])) {
        fertig();
        p = { oz: k[1], zeilen: [], mengen: [] };
        const m = ENDE.exec(' ' + k[2]) ;
        if (m) { p.mengen.push([m[1], m[2]]); p.zeilen.push((' ' + k[2]).slice(0, m.index).trim()); } else p.zeilen.push(k[2]);
        continue;
      }
      if (!p) continue;
      const m = MENGE.exec(z);
      if (m) p.mengen.push([m[1], m[2]]);
      else if (!/^(?:Übertrag|Seite\s+\d|Summe|Zwischensumme)/i.test(z)) p.zeilen.push(z);
    }
    fertig();
    return { pos, ohne };
  }

  // Kurzbeschreibung einer Bekanntmachung: "Fenster, bis 1260/2220mm: 34 St" oder "12 Stück Kunststofffenster".
  // Zeilen ohne Menge am Anfang oder Ende werden ausgelassen.
  function umfang(text) {
    const Q = `(\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+(?:,\\d+)?)\\s*(qm|${EINHEIT})\\.?`;
    const vorn = new RegExp(`^(?:[-–•*]\\s*)?(?:ca\\.?\\s*)?${Q}(?=[\\s:–-])[\\s:–-]*(\\S.{2,})$`, 'i'), hinten = new RegExp(`^(?:[-–•*]\\s*)?(.{3,}?)[:\\s,]\\s*(?:ca\\.?\\s*)?${Q}$`, 'i');
    const pos = []; let vor = '';
    for (const roh of text.split(/[\n;]/)) {
      const z = roh.replace(/\s+/g, ' ').trim().replace(/[.,]$/, '');
      const v = vorn.exec(z), h = v ? null : hinten.exec(z);
      if (v || h) {
        let [q, e, t] = v ? [v[1], v[2], v[3]] : [h[2], h[3], h[1]];
        if (h && vor && /^(?:Breite|Höhe|Länge|Tiefe)\b/i.test(t)) t = vor + ' ' + t;
        pos.push({ oz: 'B' + (pos.length + 1), qty: zahl(q), text: t.trim(), o: {}, unit: e.toLowerCase() === 'qm' ? 'm²' : norm(e) });
        vor = '';
      } else vor = /:$/.test(z) ? '' : z;
    }
    return pos;
  }

  // Einfache Liste "Nummer; Menge; Text"
  function liste(text) {
    return text.split('\n').map(l => l.split(/[;\t]/)).filter(l => l.length > 2 && /\d/.test(l[0]) && /^\s*\d/.test(l[1]))
      .map(l => ({ oz: l[0].trim(), qty: l[1].trim(), text: l.slice(2).join(';').trim(), o: {} }));
  }

  // GAEB DA XML (X81, X83 ...). doc ist ein geparstes XML-Dokument.
  function gaeb(doc) {
    const kinder = (e, n) => [...(e?.children ?? [])].filter(c => c.localName === n), alle = (e, n) => [...e.getElementsByTagNameNS('*', n)];
    const pos = []; let ohne = 0;
    for (const it of alle(doc, 'Item')) {
      const oz = [it.getAttribute('RNoPart')];
      for (let e = it.parentElement; e; e = e.parentElement) if (e.localName === 'BoQCtgy') oz.unshift(e.getAttribute('RNoPart'));
      const q = kinder(it, 'Qty')[0]?.textContent.trim(), qu = kinder(it, 'QU')[0]?.textContent.trim(), d = kinder(it, 'Description')[0];
      if (!q) { ohne++; continue; }
      const teile = n => d ? alle(d, n).map(x => (alle(x, 'p').length ? alle(x, 'p').map(y => y.textContent) : [x.textContent]).join(' ')) : [];
      const text = [...new Set([...teile('OutlineText'), ...teile('DetailTxt')].map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean))].join('. ');
      pos.push({ oz: oz.filter(Boolean).join('.'), qty: String(Number(q)).replace('.', ','), text, o: {}, unit: norm(qu) });
    }
    const eins = n => alle(doc, n)[0]?.textContent.trim();
    return { pos, ohne, titel: eins('LblPrj') || eins('NamePrj') || eins('LblBoQ') };
  }

  // Text aus einem PDF, Zeile für Zeile. pdfjs ist die PDF.js-Bibliothek.
  async function pdf(pdfjs, daten, maxSeiten = 300) {
    const dok = await pdfjs.getDocument({ data: daten, isEvalSupported: false, useSystemFonts: true, verbosity: 0 }).promise;
    const seiten = [];
    for (let i = 1; i <= Math.min(dok.numPages, maxSeiten); i++) {
      const zeilen = [];
      for (const t of (await (await dok.getPage(i)).getTextContent()).items) {
        if (!t.str?.trim()) continue;
        const y = t.transform[5], x = t.transform[4], z = zeilen.find(l => Math.abs(l.y - y) < 3);
        (z ?? zeilen[zeilen.push({ y, t: [] }) - 1]).t.push([x, t.str, x + t.width]);
      }
      seiten.push(zeilen.sort((a, b) => b.y - a.y).map(l => l.t.sort((a, b) => a[0] - b[0]).reduce((s, [x, t, e], j, a) => s + (j && x - a[j - 1][2] > 1 ? ' ' : '') + t, '')).join('\n'));
    }
    const gekuerzt = dok.numPages > maxSeiten;
    await dok.destroy();
    return { text: seiten.join('\n'), gekuerzt };
  }
  // Welche Leistung meint eine Position? Der Kurztext entscheidet, denn im Langtext einer Tür stehen auch
  // Türschließer, Wandarten und Nachweise. Was keinen passenden Preis hat, wird „eigen“ mit Begründung.
  const TUER = /t(?:ü|ue)r(?:e|en)?(?![a-zäöüß])|t(?:ü|ue)r-?(?:element|anlage|blatt mit zarge)/i;
  const FENSTER = /(?<!dach)fenster(?:elemente?n?|anlagen?|t[üu]r(?:en?)?|n|s)?(?![a-zäöüß])/i;
  const NEBEN = /^\W*(?:zulage|mehrpreis|aufpreis|bedarfsposition zulage|baustellen|bemusterung|muster|werk(?:statt)?-?(?:planung|zeichnung)|technische bearbeitung|dokumentation|revision|statische?|nachweise?|wartung|reinigung|wiedereinbau|wieder einbau|anstrich|stundenl|facharbeiter|helfer|monteur|ger[üu]st|schutz(?!t)|t[üu]r-?(?:schlie|stopp|zarge|dr[üu]ck|puffer|band|b[äa]nder|spion|schild|blatt(?! mit))|oben-?t[üu]rschl|dr[üu]cker|profilzylinder|schlie(?:ß|ss)|zarge|beschl[äa]g)/i;
  const kurztext = text => (text ?? '').replace(/\u00ad/g, '').trim().split(/(?<!\b(?:m|u|f|z|o|d|ca|inkl|einschl|incl|flg|fl|kompl|bzw|ggf|evtl|vorh|best|teilig|Gl|Alu))\.\s+(?=[A-ZÄÖÜ])/)[0].slice(0, 160);
  function leistung(text, einheit) {
    const kurz = kurztext(text), eigen = (grund, art) => ({ typ: 'eigen', grund, art });
    const alt = /demontage|demontieren|\bausbau(?:en)?\b|abbruch|abbrechen|r[üu]ckbau/i.exec(kurz), F = FENSTER.exec(kurz), T = TUER.exec(kurz);
    if (NEBEN.test(kurz)) return eigen('Für diese Nebenleistung ist kein Preis hinterlegt.');
    const gross = /(?<!\d)(?:[3-9]|1\d)\s?-\s?teilig|seitenteil/i.test(kurz) || !!T && !F && /zwei-?\s?fl|\b2-?\s?fl/i.test(kurz);
    if (alt && gross) return eigen('Für die Demontage großer oder mehrteiliger Elemente ist kein Preis hinterlegt.', 'Demontage');
    if (alt && !(/^\W*[\wäöüß-]*(?:fenster|t[üu]ren?)\b/i.test(kurz) && /(?:einschl|inkl|mit|samt)[^,]*$/i.test(kurz.slice(0, alt.index)))) return T && !F ? { typ: 'demontage', was: 'tuer' } : !kurz.replace(alt[0], '').trim() || F || /element/i.test(kurz) ? { typ: 'demontage' } : eigen('Für diese Demontage ist kein Preis hinterlegt.');
    if (/fensterb[aä]nk(?:e|en)?(?![a-zäöüß])/i.test(kurz)) return /au(?:ß|ss)en/i.test(kurz) ? eigen('Für Außenfensterbänke ist kein Preis hinterlegt.') : { typ: 'bank' };
    if (/roll+[aä]den/i.test(kurz)) return { typ: 'rollladen' };
    if (F && !T && /(?<![a-zäöüß])(?:F|G|EI|T)\s?-?\s?(?:30|60|90)(?!\d)|brandschutz|feuerschutz/i.test(kurz)) return eigen('Für Brandschutzfenster ist kein Preis hinterlegt.', 'Brandschutzfenster');
    if (F && (!T || F.index <= T.index)) return { typ: 'fenster' };
    if (!T) return einheit === 'psch' || einheit === 'h' ? eigen('Für diese Leistung ist kein Preis hinterlegt.') : FENSTER.test(text) ? { typ: '' } : eigen('Das Tool erkennt hier kein Fenster, keine Tür und keinen Rollladen.');
    if (gross) return eigen('Für Türanlagen mit Seitenteilen ist kein Preis hinterlegt.', 'Türanlage');
    const kl = /(?:\bT|\bEI2?)\s?-?\s?(30|60|90)(?!\d)/i.exec(kurz)?.[1] ?? (/feuer|brandschutz/i.test(kurz) ? /(?:\bT|\bEI2?)\s?-?\s?(30|60|90)(?!\d)/i.exec(text)?.[1] : undefined);
    // Eine Stahlzarge macht noch keine Stahltür
    const ohneZarge = kurz.replace(/stahl-?\s?(?:umfassungs|block|eck)?-?zargen?/gi, '');
    const mat = /holz-?\s?alu/i.test(kurz) ? 'holzalu' : /\bstahl|metall-?blech/i.test(ohneZarge) ? 'stahl' : /\balu/i.test(kurz) ? 'alu' : /glast[üu]r|ganzglas/i.test(kurz) ? 'glas' : /holz|r[öo]hrenspan|\bHPL|\bCPL/i.test(kurz) ? 'holz' : /kunststoff/i.test(kurz) ? 'kunststoff' : '';
    const zwei = /zwei-?\s?fl|\b2-?\s?fl|\bT\s?-?\s?\d0\s*-\s*2(?!\d)/i.test(kurz), schutz = kl || /feuer|brandschutz|rauchschutz|\bRS\b/i.test(kurz), M = { alu: 'aus Aluminium', holz: 'aus Holz', holzalu: 'in Holz-Alu', glas: 'aus Glas', kunststoff: 'aus Kunststoff' };
    if (schutz) {
      if (zwei) return eigen('Für zweiflüglige Schutztüren ist kein Preis hinterlegt.', 'Feuerschutztür');
      if (!kl) return /rauchschutz|\bRS\b/i.test(kurz) ? eigen('Für reine Rauchschutztüren ist kein Preis hinterlegt.', 'Rauchschutztür') : { typ: 'brandtuer', kl: '' };
      const m = mat || (/\bstahl-?(?:feuer|t[üu]r|brand)/i.test(text) ? 'stahl' : '');
      if (m !== 'stahl' || kl === '60') return eigen(`Für Feuerschutztüren ${kl === '60' ? 'T60' : M[m] ?? 'ohne Materialangabe'} ist kein Preis hinterlegt.`, 'Feuerschutztür');
      return { typ: 'brandtuer', kl };
    }
    const aussen = /au(?:ß|ss)en|haust|eingangst/i.test(kurz), innen = /innen|zimmer|b[üu]ro|\bWC/i.test(kurz) && !aussen;
    if (zwei) return eigen('Für zweiflüglige Türen ist kein Preis hinterlegt.', innen ? 'Innentür' : 'Tür');
    if (mat === 'stahl') return { typ: 'stahltuer' };
    if (aussen) return { typ: 'tuer' };
    if (innen || mat === 'holz') return !mat || mat === 'holz' ? { typ: 'innentuer' } : eigen(`Für Innentüren ${M[mat]} ist kein Preis hinterlegt.`, 'Innentür');
    return eigen('Aus dem Text geht nicht hervor, ob es eine Haustür oder eine Innentür ist.', 'Tür');
  }
  return { leistung, kurztext, ortszeit, fristAusText, nummer, sauber, positionen, umfang, liste, gaeb, pdf, norm };
})();
