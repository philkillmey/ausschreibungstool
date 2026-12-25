// Preisdatenbank für häufige Zusatzleistungen und Suche nach Preisvorschlägen.
// Material: recherchierte Netto-Händlerpreise (25.12.2026, aus Suchauszügen). Minuten: Annahmen, außer es steht anders da.
// Das sind Vorschläge. Sie gelten nie als Firmenpreis, das PDF bleibt damit ein Entwurf.
globalThis.Preise = (() => {
  const Q = {
    schliesser: ['automatikshop.de', 'https://www.automatikshop.de/geze-obentuerschliesser-ts-5000-l'],
    bank: ['fensterbank-profi.de', 'https://www.fensterbank-profi.de/aluminium-fensterbaenke'],
    raff: ['blauarbeit.de', 'https://ratgeber.blauarbeit.de/kosten-preise/raffstore-kosten'],
    insekt: ['makemywork.de', 'https://makemywork.de/ratgeber/insektenschutz-fenster-tueren-kosten-montage'],
    holzbrand: ['habefa.de', 'https://www.habefa.de/shop/artikel/t30-1_holz_brandschutztuer875_x_2000_mmschoerghubertyp_3_0_922.html'],
    zarge: ['bauhaus.info', 'https://www.bauhaus.info/stahlzargen/hoermann-stahlzarge-staenderwerk/p/14377777'],
    blatt: ['holzland.de', 'https://www.holzland.de/p/zimmertuer-cpl-fachwerk-eiche-honig-roehrenspan/HL1697967/'],
    f30: ['brandschutzshop24.de', 'https://brandschutzshop24.de/brandschutzfestverglasung-f30-aussenanwendung-aluminium/'],
    wand: ['dieobjekteinrichtung.com', 'https://dieobjekteinrichtung.com/ratgeber/mobile-trennwaende'],
    fmass: ['alleantworten.de', 'https://alleantworten.de/welche-fenstergroesse-neubau'],
    hmass: ['aroundhome.de', 'https://www.aroundhome.de/haustuer/masse/'],
    imass: ['hausjournal.net', 'https://www.hausjournal.net/tuer-standardmass'],
    smass: ['tuerenundklappen.de', 'https://www.tuerenundklappen.de/Hoermann-MZ-1-Mehrzwecktuer-875-mm-x-2000-mm'],
    markt: ['baulinks.de', 'https://www.baulinks.de/webplugin/2015/0573.php4'],
    uw: ['finanztip.de', 'https://www.finanztip.de/energetische-sanierung/foerderung-fenster/'],
    stopper: ['deinetuer.de', 'https://www.deinetuer.de/bodentuerstopper-edelstahl-klein-mit-bodenfestigung-suedmetall.html']
  };
  // mat: Material netto in €, je m² bei flaeche. min: Montageminuten je Einheit
  const DB = [
    { id: 'schliesser', name: 'Obentürschließer mit Gleitschiene, einflüglig', re: /t[üu]rschlie(?:ß|ss)er/i, nicht: /2-?\s?fl|zwei-?\s?fl|boden-?t[üu]rschlie|integriert|antrieb|feststell/i, einheit: 'Stk', mat: 146, min: 60, q: 'schliesser', info: 'GEZE TS 5000 L beim Händler, andere Modelle 89 bis 234 €' },
    { id: 'aussenbank', name: 'Außenfensterbank Aluminium', re: /au(?:ß|ss)en-?\s?fensterb[aä]nk|fensterb[aä]nk\w*,?\s*au(?:ß|ss)en/i, nicht: /naturstein|betonwerkstein|kupfer|zink/i, einheit: 'm', mat: 20, min: 20, q: 'bank', info: '23,77 € brutto je Meter, 180 mm tief, silber' },
    { id: 'raffstore', name: 'Raffstore mit Kasten und Motor', re: /raffstore|au(?:ß|ss)en-?jalousie/i, nicht: /steuerung|schalter|zentrale/i, einheit: 'Stk', flaeche: true, mat: 265, min: 90, q: 'raff', info: '220 bis 410 € brutto je m² ohne Montage' },
    { id: 'insekt', name: 'Insektenschutz, Spannrahmen für Fenster', re: /insektenschutz|fliegengitter/i, nicht: /t[üu]r|rollo|schacht/i, einheit: 'Stk', mat: 100, min: 30, q: 'insekt', info: '80 bis 150 € brutto je Rahmen ohne Montage' },
    { id: 'stopper', name: 'Türstopper Edelstahl', re: /t[üu]r-?(?:stopper|puffer)/i, nicht: /feststell|magnet/i, einheit: 'Stk', mat: 14, min: 15, q: 'stopper', info: '16,90 € brutto bei einem Händler' },
    { id: 'holzbrand', name: 'Holz-Feuerschutztür T30 mit Stahlzarge, einflüglig', re: /^(?=.*holz)(?=.*t[üu]r)(?=.*\bT\s?-?\s?30)/i, nicht: /stahl-?t[üu]r|\b[TF]\s?-?\s?(?:60|90)|zwei|2-?\s?fl|\balu|glas|teilig|seitenteil|schlie/i, einheit: 'Stk', mat: 861, min: 240, q: 'holzbrand', info: '1.025 € brutto für ein Modell mit HPL-Oberfläche, 875 x 2000 mm' },
    { id: 'stahlzarge', name: 'Stahlzarge für Innentür', re: /^\W*stahl-?\s?(?:umfassungs|block|eck)?-?zargen?/i, nicht: /\bT\s?-?\s?\d0|brand|feuer|rauch|schiebe|zwei|2-?\s?fl/i, einheit: 'Stk', mat: 104, min: 45, q: 'zarge', info: '124 € brutto für 875 x 2000 mm, 100 mm Wandstärke' },
    { id: 'tuerblatt', name: 'Türblatt Holz, ohne Zarge', re: /t[üu]rbl[aä]tt/i, nicht: /k[üu]rz|mit zarge|\bT\s?-?\s?\d0|brand|feuer|rauch|glas|stahl(?!zarge)|\balu|zwei|2-?\s?fl|bearbeit|schleif|streich|lasier|lackier/i, einheit: 'Stk', mat: 155, min: 30, q: 'blatt', info: '184,95 € brutto für ein einfaches Türblatt, Schallschutz und Nassraum kosten mehr' },
    { id: 'f30fenster', name: 'Brandschutzfenster F30, fest verglast', re: /^(?=.*(?:fenster|festverglasung))(?=.*\b(?:F|EI)\s?-?\s?30(?!\d))/i, nicht: /t[üu]r|\b(?:F|EI)\s?-?\s?[69]0/i, einheit: 'Stk', mat: 1450, min: 180, q: 'f30', info: '1.725,50 € brutto für ein Element aus Aluminium, Größe nicht genannt' },
    { id: 'trennwand', name: 'Mobile Trennwand, Faltwand mit Schiene', re: /(?:mobile|bewegliche)\s+trennw|faltw[aä]nd|schiebew[aä]nd/i, nicht: /wc|sanit/i, einheit: 'Stk', flaeche: true, mat: 880, min: 480, q: 'wand', info: '700 bis 1.400 € brutto je m²' }
  ];
  // Vergleichswerte für fehlende Angaben. Feuerschutzklasse und Menge stehen hier bewusst nicht: Die nennt nur der Auftraggeber.
  const masse = (b, h, q, info) => ({ b: [b, q, info], h: [h, q, info] });
  const ANGABEN = {
    fenster: { ...masse('1230', '1480', 'fmass', 'gängige Fenstergröße'), mat: ['kunststoff', 'markt', 'häufigstes Material in Deutschland, Stand 2014'], uw: ['0,95', 'uw', 'Höchstwert für die Förderung beim Fenstertausch'] },
    rollladen: masse('1230', '1480', 'fmass', 'passend zur gängigen Fenstergröße'),
    tuer: masse('1100', '2100', 'hmass', 'gängige Haustürgröße'),
    innentuer: masse('860', '1985', 'imass', 'gängige Türblattgröße'),
    brandtuer: masse('875', '2000', 'smass', 'gängiges Bestellmaß für Stahltüren'),
    stahltuer: masse('875', '2000', 'smass', 'gängiges Bestellmaß für Stahltüren')
  };
  const WEG = /demont|r[üu]ckbau|abbruch|ausbau|entsorg|entfern|instandsetz|reparatur|reinig|wartung|wiedereinbau/i;
  const FUELL = new Set('und oder mit ohne der die das für aus von bis zum zur inkl einschl liefern montieren einbauen herstellen stück test'.split(' '));
  const worte = s => new Set((s ?? '').toLowerCase().replace(/ß/g, 'ss').split(/[^a-zäöü0-9]+/).filter(w => w.length > 2 && !FUELL.has(w)));
  // Wie viele Wörter des Preiseintrags stehen im Kurztext? Zusammengesetzte Wörter zählen auch.
  function naehe(name, kurz) {
    const A = [...worte(name)], B = [...worte(kurz)]; if (!A.length) return 0;
    return A.filter(a => B.some(b => a === b || (a.length > 5 && b.includes(a)) || (b.length > 5 && a.includes(b)))).length / A.length;
  }
  const kurztext = t => globalThis.Lesen.kurztext(t);
  // Reihenfolge: eigene Artikel, eingelesene Preisdatenbank, dann die mitgelieferten Marktwerte. Eine Zuordnung ist immer nur ein Vorschlag.
  function vorschlag(text, einheit, eigene = [], gekauft = [], norm = x => x) {
    const kurz = kurztext(text), e = einheit || 'Stk', num = x => Number(String(x ?? '').replace(/\./g, '').replace(',', '.'));
    const beste = (L, passt) => L.filter(passt).map(x => [naehe(x.name, kurz), x]).filter(x => x[0] >= .6).sort((a, b) => b[0] - a[0] || b[1].name.length - a[1].name.length)[0]?.[1];
    const k = beste(eigene, x => x.typ === 'eigen' && num(x.preis) > 0);
    if (k) return { art: 'eigen', id: k.id, name: k.name, test: !!k.test };
    const g = beste(gekauft, x => num(x.preis) > 0 && norm(x.einheit || 'Stk') === e);
    if (g) return { art: 'db', name: g.name, preis: g.preis };
    if (WEG.test(kurz)) return null;
    const d = DB.find(d => d.re.test(kurz) && !d.nicht.test(kurz) && d.einheit === e);
    return d ? { art: 'markt', id: d.id, name: d.name } : null;
  }
  return { DB, Q, ANGABEN, vorschlag, kurztext };
})();
