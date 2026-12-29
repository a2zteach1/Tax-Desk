/* Turns text from documents into suggested figures. Everything runs in the browser. */
(function (root) {
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const iso = (y, m, d) => {
    y = +y; if (y < 100) y += 2000;
    const t = new Date(Date.UTC(y, m - 1, +d));
    return t.getUTCMonth() === m - 1 ? t.toISOString().slice(0, 10) : '';
  };
  function findDate(s) {
    let m = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
    if (m) return { date: iso(m[1], +m[2], m[3]), raw: m[0] };
    m = s.match(/\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})\b/);
    if (m) return { date: iso(m[3], +m[2], m[1]), raw: m[0] };
    m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{4})\b/i);
    if (m) return { date: iso(m[3], MONTHS[m[2].toLowerCase()], m[1]), raw: m[0] };
    return null;
  }
  function amounts(s) {
    const out = []; const re = /(£\s?)?(?<![\w\/.\-])(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?(?![\w\/%]|[.\-]\d|,\d)/g; let m;
    while ((m = re.exec(s))) out.push({ value: parseFloat((m[2] + (m[3] || '')).replace(/,/g, '')), strong: !!(m[1] || m[3] || m[2].includes(',')) });
    return out;
  }
  /* order matters: first match wins */
  const OTHER = [
    ['statePension', /state pension/i], ['taxPension', /pension.*\btax (deducted|paid)/i],
    ['pensionRas', /pension contribution/i], ['pension', /pension/i],
    ['taxPaye', /tax (deducted|paid)|paye tax/i], ['pay', /(total |gross )?pay\b|salary|p60|p45/i],
    ['interest', /(?<!mortgage |loan )interest(?!.*(mortgage|loan))/i], ['dividends', /dividend/i], ['giftAid', /gift aid|donation/i]
  ];
  const LINES = [
    ['finance', /mortgage|loan interest|finance (cost|charge)|arrangement fee/i],
    ['domestic', /fridge|freezer|washing machine|cooker|oven|sofa|bed\b|carpet|curtain|furniture|dishwasher/i],
    ['legal', /management fee|agent'?s? fee|letting fee|accountan|solicitor|legal|inventory|reference/i],
    ['rates', /insurance|ground rent|service charge|council tax|water rates/i],
    ['repairs', /repair|boiler|plumb|electric|gas safety|eicr|roof|paint|decorat|maintenance|replac/i],
    ['services', /cleaning|cleaner|garden|wages|caretaker/i],
    ['rent', /\brent(al)?\b/i],
    ['other', /invoice|fee|cost|advert|travel|phone/i]
  ];
  function read(text, source) {
    const out = [];
    String(text).split(/\r?\n/).forEach((line, i) => {
      const s = line.trim(); if (!s) return;
      const d = findDate(s);
      const rest = (d ? s.replace(d.raw, ' ') : s).replace(/\b(19|20)\d\d[-\/]\d\d\b/g, ' ').replace(/\bP(60|45|11D)\b/gi, ' ').replace(/\b(ref|invoice|inv|no)\.?\s*[:#]?\s*\d+/gi, ' ');
      let a = amounts(rest); const strong = a.filter(x => x.strong); if (strong.length) a = strong;
      if (!a.length) return;
      const amt = a[a.length - 1];
      const src = source + ', line ' + (i + 1);
      let conf = (amt.strong ? 60 : 35) + (d ? 20 : 0) + (a.length === 1 ? 15 : 0);
      const cat = LINES.find(x => x[1].test(s));
      const oth = OTHER.find(x => x[1].test(/p60|p45/i.test(source) && /tax/i.test(s) ? 'tax deducted' : s));
      if (oth && !(cat && d && oth[0] !== 'interest') && !(cat && cat[0] === 'finance')) {
        let value = amt.value;
        if (oth[0] === 'statePension' && /week/i.test(s)) { value = Math.round(value * 5200) / 100; conf = 40; }
        out.push({ type: 'other', field: oth[0], amount: value, text: s, source: src, confidence: conf });
      } else if (cat) out.push({ type: 'line', category: cat[0], amount: amt.value, date: d ? d.date : '', text: s, source: src, confidence: conf });
    });
    return out;
  }
  const api = { read, findDate, amounts };
  if (typeof module !== 'undefined') module.exports = api; else root.Reader = api;
})(this);
