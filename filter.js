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
    if (!punkte) contra.push('Kein Fensterbau erkannt');
    const stark = punkte >= 40;
    const orte = [].concat(t.nuts || []);
    const treffer = orte.find(n => regionen.includes(n));
    if (treffer) { punkte += 10; pro.push(REGIONEN[treffer]); }
    else if (orte.some(n => REGIONEN[n])) contra.push('Außerhalb der Region: ' + REGIONEN[orte.find(n => REGIONEN[n])]);
    else if (orte.some(n => !n.startsWith('DE') || (n.length > 2 && !'DED'.startsWith(n.slice(0, 3))))) contra.push('Außerhalb von Sachsen');
    else offen.push('Ort ungenau, bitte prüfen');
    if (t.fristText) offen.push(t.fristText === 'mehrere' ? 'Mehrere Fristen im Text, bitte prüfen' : 'Frist aus dem Text gelesen, bitte prüfen');
    if (t.teilnahme) offen.push('Erst Teilnahmeantrag, dann Angebot');
    const d = tage(t.frist, heute);
    if (d === null) offen.push('Abgabefrist fehlt');
    else if (new Date(t.frist) < heute) contra.push('Frist abgelaufen');
    else if (d < 7) offen.push('Wenig Zeit bis zur Abgabe');
    return { punkte, pro, contra, offen, tage: d, stark, passt: !contra.length };
  }
  return { REGIONEN, START, CPV, WORT, pruefe };
})();
