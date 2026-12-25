// Formblätter 221 (Zuschlagskalkulation) und 223 (Aufgliederung der Einheitspreise) aus der fertigen Kalkulation.
// Rechnet nur um, was die Kalkulation schon enthält. Die Summen stimmen auf den Cent mit dem Angebot überein.
globalThis.Formblatt = (() => {
  const c2 = n => Math.round(n * 100) / 100, de = (n, d = 2) => n.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  // pos: [{oz,text,qty,unit,ep,min,lohn,zl,fertig}], w: {lohn,z_lohn,z_material,lgk,lnk,bgk,wb,wl,g} als Zahlen
  function rechne(pos, w) {
    const fehler = [], leer = Object.entries(w).filter(([, v]) => !Number.isFinite(v) || v < 0).map(x => x[0]);
    if (leer.length) return { fehler: ['Bei den Angaben für Formblatt 221 fehlt ein Wert.'] };
    const zeilen = pos.map(p => {
      const loehne = p.fertig ? 0 : c2(p.lohn + p.zl), stoffe = p.fertig ? 0 : c2(p.ep - loehne);
      return { oz: p.oz, text: p.text, qty: p.qty, unit: p.unit, std: p.fertig ? null : p.min / 60, loehne, stoffe, sonst: p.fertig ? p.ep : 0, nu: !!p.nu, ep: p.ep };
    });
    const summe = f => c2(zeilen.reduce((s, z) => s + c2(f(z) * z.qty), 0));
    const lgk = w.lohn * w.lgk / 100, lnk = w.lohn * w.lnk / 100, kl = w.lohn + lgk + lnk, vl = w.lohn * (1 + w.z_lohn / 100), zKl = (vl / kl - 1) * 100;
    const fest = w.bgk + w.wb + w.wl + w.g, agkL = zKl - fest, agkS = w.z_material - fest;
    if (agkL < 0) fehler.push(`Der Zuschlag auf Lohn von ${de(w.z_lohn, 1)} % reicht nicht für lohngebundene Kosten, Baustelle, Wagnis und Gewinn. Es fehlen ${de(-agkL, 1)} Prozentpunkte.`);
    if (agkS < 0) fehler.push(`Der Zuschlag auf Material von ${de(w.z_material, 1)} % reicht nicht für Baustelle, Wagnis und Gewinn. Es fehlen ${de(-agkS, 1)} Prozentpunkte.`);
    // Leistungen von Partnern (Nachunternehmer) stehen im Formblatt 221 in einer eigenen Zeile
    const netto = summe(z => z.ep), nu = summe(z => z.nu ? z.sonst : 0), zN = w.z_partner ?? 0, agkN = zN - fest, sonst = c2(summe(z => z.sonst) - nu), std = zeilen.reduce((s, z) => s + (z.std ?? 0) * z.qty, 0);
    const stoffe = summe(z => z.stoffe), loehne = c2(netto - sonst - nu - stoffe);
    if (nu && agkN < 0) fehler.push(`Der Zuschlag auf Partnerleistungen von ${de(zN, 1)} % reicht nicht für Baustelle, Wagnis und Gewinn. Es fehlen ${de(-agkN, 1)} Prozentpunkte.`);
    return { fehler, zeilen, ml: w.lohn, lgk, lnk, kl, vl, zKl, agkL, agkS, w, std, loehne, stoffe, stoffeHk: c2(stoffe / (1 + w.z_material / 100)), sonst, nu, zN, agkN, nuHk: c2(nu / (1 + zN / 100)), netto, ohneStd: zeilen.filter(z => z.std == null).map(z => z.oz) };
  }
  // Feldnamen des amtlichen Formblatts 221 (VHB-Bund, Ausgabe 2017)
  function felder221(r, firma, datum) {
    const w = r.w, F = { BIETER_BEZEICHNUNG: firma, BIETER_DATUM: datum, BIETER_MITTELLOHN: de(r.ml), BIETER_LOHNZUSATZKOSTEN_ZUSCHLAG_PROZENT: de(w.lgk), BIETER_LOHNZUSATZKOSTEN: de(r.lgk), BIETER_LOHNNEBENKOSTEN_ZUSCHLAG_PROZENT: de(w.lnk), BIETER_LOHNNEBENKOSTEN: de(r.lnk), BIETER_KALKULATIONSLOHN: de(r.kl), BIETER_ZUSCHLAG_AUF_KALKULATIONSLOHN_ZUSCHLAG_PROZENT: de(r.zKl), BIETER_ZUSCHLAG_AUF_KALKULATIONSLOHN: de(r.vl - r.kl), BIETER_VERRECHNUNGSLOHN: de(r.vl) };
    for (const [k, agk, ges] of [['LOHN', r.agkL, r.zKl], ['STOFFKOSTEN', r.agkS, w.z_material], ...r.nu ? [['NACHUNTERNEHMER_LEISTUNGEN', r.agkN, r.zN]] : []])
      Object.assign(F, { ['BIETER_BAUSTELLENGEMEINKOSTEN_' + k]: de(w.bgk), ['BIETER_ALLGEMEINE_GESCHAEFTSKOSTEN_' + k]: de(agk), ['BIETER_GEWINN_' + k]: de(w.g), ['BIETER_WAGNIS_BETRIEB_' + k]: de(w.wb), ['BIETER_WAGNIS_LEISTUNG_' + k]: de(w.wl), ['BIETER_GESAMTZUSCHLAEGE_' + k]: de(ges) });
    Object.assign(F, { 'BIETER_EIGENE _LOHNKOSTEN_VERRECHNUNGSLOHN': de(r.vl), 'BIETER_EIGENE _LOHNKOSTEN_GESAMTSTUNDEN': de(r.std), BIETER_EIGENE_LOHNKOSTEN: de(r.loehne), BIETER_STOFFKOSTEN_UNMITTELBARE_HK: de(r.stoffeHk), BIETER_STOFFKOSTEN_GESAMTZUSCHLAEGE_PROZENT: de(w.z_material), BIETER_STOFFKOSTEN_ANGEBOTSSUMME: de(r.stoffe), BIETER_ANGEBOTSSUMME_OHNE_UST: de(r.netto) });
    if (r.sonst) Object.assign(F, { BIETER_SONSTIGE_KOSTEN_UNMITTELBARE_HK: de(r.sonst), BIETER_SONSTIGE_KOSTEN_GESAMTZUSCHLAEGE_PROZENT: de(0), BIETER_SONSTIGE_KOSTEN_ANGEBOTSSUMME: de(r.sonst), BIETER_GESAMTZUSCHLAEGE_SONSTIGE_KOSTEN: de(0) });
    if (r.nu) Object.assign(F, { BIETER_NACHUNTERNEHMERLEISTUNGEN_UNMITTELBARE_HK: de(r.nuHk), BIETER_NACHUNTERNEHMERLEISTUNGEN_GESAMTZUSCHLAEGE_PROZENT: de(r.zN), BIETER_NACHUNTERNEHMERLEISTUNGEN_ANGEBOTSSUMME: de(r.nu) });
    F.BIETER_EVTL_ERLAEUTERUNGEN = 'Einheitspreise sind je Einheit auf Cent gerundet, daraus entstehen kleine Rundungsdifferenzen.' + (r.sonst ? ' Sonstige Kosten: Leistungen zum Festpreis ohne weiteren Zuschlag.' : '');
    return F;
  }
  async function fuelle221(PDFLib, daten, F, entwurf) {
    const d = await PDFLib.PDFDocument.load(daten), f = d.getForm(), da = new Set(f.getFields().map(x => x.getName()));
    if (!da.has('BIETER_VERRECHNUNGSLOHN') || !da.has('BIETER_STOFFKOSTEN_ANGEBOTSSUMME')) throw new Error('Das ist kein ausfüllbares Formblatt 221.');
    for (const [k, v] of Object.entries(F)) if (da.has(k)) { const x = f.getTextField(k); if (x.isReadOnly()) continue; if (x.getMaxLength() !== undefined && x.getMaxLength() < v.length) x.removeMaxLength(); x.setText(v); }
    if (entwurf) { const s = await d.embedFont(PDFLib.StandardFonts.HelveticaBold); for (const p of d.getPages()) p.drawText(entwurf, { x: 57, y: p.getHeight() - 16, size: 8, font: s, color: PDFLib.rgb(.72, .21, 0) }); }
    return d.save();
  }
  const rtf = s => String(s).replace(/[\\{}]/g, '\\$&').replace(/[^\x20-\x7e]/g, z => `\\u${z.charCodeAt(0) > 32767 ? z.charCodeAt(0) - 65536 : z.charCodeAt(0)}?`);
  const roh = s => s.replace(/\\'([0-9a-f]{2})/gi, (m, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\[a-z]+-?\d* ?|[{}\r\n]/gi, '').trim();
  const ozNorm = s => String(s).trim().replace(/\.$/, '').split('.').map(x => x.replace(/^0+(?=\w)/, '')).join('.');
  // Formblatt 223 als RTF: der Auftraggeber hat Positionen und Mengen schon eingetragen, es fehlen nur Zeitansatz und Preise
  function fuelle223(text, r, firma, datum, entwurf) {
    const Z = new Map(r.zeilen.map(z => [ozNorm(z.oz), z])), voll = new Set();
    const setz = (zelle, wert, rechts = true) => zelle + `${rechts ? '\\qr ' : ''}{\\f0 \\fs14 \\cf1 ${rtf(wert)}}`;
    const out = text.split(/(\\row(?![a-z]))/).map(teil => {
      const z = teil.split(/\\cell(?![a-z])/); if (z.length < 3) return teil;
      const oz = ozNorm(roh(z[0].slice(z[0].lastIndexOf('\\pard')))), p = z.length === 11 && Z.get(oz);
      if (p) {
        voll.add(oz);
        [p.std == null ? '' : de(p.std), p.loehne ? de(p.loehne) : '', p.stoffe ? de(p.stoffe) : '', '', p.sonst ? de(p.sonst) : '', de(p.ep)].forEach((v, i) => { if (v) z[4 + i] = setz(z[4 + i], v); });
      } else for (let i = 0; i < z.length - 1; i++) {
        const t = roh(z[i].slice(z[i].lastIndexOf('\\pard')));
        if (t === 'Bieter') z[i] = setz(z[i], firma + (entwurf ? ' - ENTWURF, NICHT ABGEBEN' : ''), false); else if (t === 'Datum') z[i] = setz(z[i] + '\\line ', datum, false);
      }
      return z.join('\\cell');
    }).join('');
    if (!voll.size) throw new Error('Im Formblatt 223 wurde keine Position aus der Kalkulation gefunden.');
    return { rtf: out, fehlt: r.zeilen.filter(z => !voll.has(ozNorm(z.oz))).map(z => z.oz) };
  }
  return { rechne, felder221, fuelle221, fuelle223, de };
})();
