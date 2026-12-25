// Entscheidet, welche Bekanntmachungen zum Betrieb passen.
// Wird von der App (index.html) und vom Abrufskript gemeinsam benutzt.
globalThis.VergabeFilter = (() => {
  const REGIONEN = {
    DED21: 'Dresden, Stadt', DED2C: 'Bautzen', DED2D: 'Görlitz', DED2E: 'Meißen', DED2F: 'Sächs. Schweiz-Osterzgebirge',
    DED41: 'Chemnitz, Stadt', DED42: 'Erzgebirgskreis', DED43: 'Mittelsachsen', DED44: 'Vogtlandkreis', DED45: 'Zwickau',
    DED51: 'Leipzig, Stadt', DED52: 'Landkreis Leipzig', DED53: 'Nordsachsen'
  };
  // Voreinstellung: Raum Dresden und Raum Chemnitz ohne die weiten Ränder
  const START = ['DED21', 'DED2E', 'DED2F', 'DED41', 'DED42', 'DED43', 'DED45'];
  // CPV = europäische Leistungsnummern. 45421100 bis 45421132: Türen und Fenster einbauen. 45421142 bis 45421145: Läden, Jalousien, Markisen, Rollläden.
  // 44221: Fenster und Türen (Lieferung). 45441: Verglasung. Trockenbau und Abhangdecken (45421141, 45421146) sind bewusst nicht dabei.
  const CPV = ['4542110', '4542111', '4542112', '4542113', '45421142', '45421143', '45421144', '45421145', '44221', '45441'];
  // Stückzahl bei Fenstern im Text, z. B. "12 Stück Kunststoff-Fenster" oder "Fenster, 1-flg: 34 St"
  const MENGE = /\d+[ \t]*(?:stück|stck|stk|st|x)\.?[ \t][^\n;]{0,40}?fenster(?!b[aä]nk|\w*(?:reinig|putz))|fenster(?!b[aä]nk|\w*(?:reinig|putz))[^\n;]{0,80}?[: \t]\s*\d+\s*(?:st|stk|stück)\b/i;
  // Zeitfenster und Fensterreinigung sind bewusst ausgeschlossen
  const WORT = /(?<!zeit)fenster(?!\w*(?:reinig|putz))|haust[üu]r|au(?:ß|ss)ent[üu]r|roll?laden|rolll[äa]den|raffstore/i;
  // Bei Webseiten steht oft nur der Titel. Diese Gewerke enthalten häufig Fenster.
  const NAHE = /tischler|metallbau|alu-?(?:glas|elemente)|fassadenbau/i;
  const ST = String.raw`(?:stück|stck|stk|st)`, FE = String.raw`(?<!dachflächen|dach|innen)fenster(?!b[aä]nk|\w*(?:reinig|putz))`, TU = String.raw`(?:au(?:ß|ss)en|haus)t[üu]r`;
  const NICHT = /demont|rückbau|abbruch|entsorg|instandsetz|reparatur|streich|abdeck/i;
  // Zählt Fenster und Außentüren aus einer Beschreibung, nur für die grobe Übersicht
  function mengen(text) {
    const zaehle = w => (text ?? '').split(/[\n;]/).reduce((s, z) => {
      if (NICHT.test(z)) return s;
      const m = new RegExp(String.raw`(\d{1,4})[ \t]*${ST}\.?[ \t]+[^\d]{0,40}?${w}`, 'i').exec(z) ?? new RegExp(String.raw`${w}.{0,80}?[: \t](\d{1,4})[ \t]*${ST}\b`, 'i').exec(z);
      return s + (m ? Number(m[1]) : 0);
    }, 0);
    return { fenster: zaehle(FE), tuer: zaehle(TU) };
  }
  const ARTEN = { fenster: 'Fenster', tuer: 'Türen', sonne: 'Rollläden und Sonnenschutz', glas: 'Verglasung', neben: 'Fenster nur erwähnt' };
  function arten(t) {
    const c = (t.cpv || []).map(String), hat = r => c.some(x => r.test(x)), ti = t.titel || '', tx = t.text || '', a = [];
    if (hat(/^454211(?:00|10|12|30|32)|^44221(?:000|100|11)/) || /(?<!zeit)fenster(?!b[aä]nk|\w*(?:reinig|putz))/i.test(ti) || MENGE.test(tx)) a.push('fenster');
    if (hat(/^454211(?:00|10|11|2|30|31)|^44221(?:000|2)/) || /t[üu]r(?:en|elemente?|anlagen?)?(?![a-zäöüß])/i.test(ti) || mengen(tx).tuer) a.push('tuer');
    if (hat(/^4542114[2-5]|^442214/) || /roll?l[aä]den|raffstore|jalousie|sonnenschutz|markise/i.test(ti)) a.push('sonne');
    if (hat(/^45441/) || /verglasung/i.test(ti)) a.push('glas');
    return a.length ? a : ['neben'];
  }
  const tage = (frist, heute = new Date()) => frist ? Math.floor((new Date(frist) - heute) / 864e5) : null;

  function pruefe(t, regionen = START, heute = new Date()) {
    const pro = [], contra = [], offen = [];
    const cpv = (t.cpv || []).find(c => CPV.some(p => String(c).startsWith(p)));
    const titel = WORT.exec(t.titel || ''), text = WORT.exec(t.text || ''), menge = MENGE.exec(t.text || '');
    let punkte = 0;
    if (cpv) { punkte += 50; pro.push('Leistungsnummer ' + cpv); }
    if (titel) { punkte += 40; pro.push('„' + titel[0] + '“ im Titel'); }
    else if (menge) { punkte += 40; pro.push('„' + menge[0].replace(/\s+/g, ' ') + '“ im Text'); }
    else if (text) { punkte += 20; pro.push('„' + text[0] + '“ im Text'); }
    if (!punkte && t.web && NAHE.test((t.titel || '') + ' ' + (t.text || ''))) { punkte += 20; pro.push('Tischler- oder Metallbau, Fenster möglich'); }
    if (!punkte) contra.push('Kein Fensterbau erkannt');
    const stark = punkte >= 40;
    const orte = [].concat(t.nuts || []);
    if (t.web) pro.push('Gefunden auf ' + t.web);
    const treffer = orte.find(n => regionen.includes(n));
    if (treffer) { punkte += 10; pro.push(REGIONEN[treffer]); }
    else if (orte.some(n => REGIONEN[n])) contra.push('Außerhalb der Region: ' + REGIONEN[orte.find(n => REGIONEN[n])]);
    else if (orte.some(n => !n.startsWith('DE') || (n.length > 2 && !'DED'.startsWith(n.slice(0, 3))))) contra.push('Außerhalb von Sachsen');
    else if (!t.web) offen.push('Ort ungenau, bitte prüfen');
    if (t.fristText) offen.push(t.fristText === 'mehrere' ? 'Mehrere Fristen im Text, bitte prüfen' : t.fristText === 'ohneZeit' ? 'Uhrzeit der Abgabe fehlt, bitte prüfen' : 'Frist aus dem Text gelesen, bitte prüfen');
    if (t.teilnahme) offen.push('Erst Teilnahmeantrag, dann Angebot');
    const d = tage(t.frist, heute);
    if (d === null) offen.push('Abgabefrist fehlt');
    else if (new Date(t.frist) < heute) contra.push('Frist abgelaufen');
    else if (d < 7) offen.push('Wenig Zeit bis zur Abgabe');
    return { punkte, pro, contra, offen, tage: d, stark, passt: !contra.length };
  }
  return { REGIONEN, START, CPV, WORT, NAHE, ARTEN, arten, mengen, pruefe };
})();
