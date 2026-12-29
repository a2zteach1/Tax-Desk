/* TaxDesk tax engine: 2025-26, England, Wales and Northern Ireland only. */
(function (root) {
  const R = { year: '2025-26', from: '2025-04-06', to: '2026-04-05', pa: 12570, taperFrom: 100000,
    basicBand: 37700, additionalFrom: 125140, basic: 0.20, higher: 0.40, additional: 0.45,
    srsLimit: 5000, psaBasic: 1000, psaHigher: 500, divAllow: 500,
    div: [0.0875, 0.3375, 0.3935], propertyAllowance: 1000 };
  const CATS = [
    { id: 'rent', label: 'Rental income', box: '20', kind: 'income' },
    { id: 'rates', label: 'Rent, rates, insurance, ground rent', box: '24', kind: 'expense' },
    { id: 'repairs', label: 'Repairs and maintenance', box: '25', kind: 'expense' },
    { id: 'finance', label: 'Loan / mortgage interest and finance', box: '26/44', kind: 'finance' },
    { id: 'legal', label: 'Legal, management, professional fees', box: '27', kind: 'expense' },
    { id: 'services', label: 'Services provided, wages', box: '28', kind: 'expense' },
    { id: 'other', label: 'Other allowable expenses', box: '29', kind: 'expense' },
    { id: 'domestic', label: 'Replacing domestic items', box: '36', kind: 'expense' }
  ];
  const n = v => { const x = parseFloat(String(v == null ? '' : v).replace(/[£,\s]/g, '')); return isFinite(x) ? x : 0; };
  const p = v => Math.round((v + Number.EPSILON) * 100) / 100;

  function property(data) {
    const boxes = {}; const per = {};
    const add = (k, v) => boxes[k] = p((boxes[k] || 0) + v);
    let income = 0, expenses = 0, resFin = 0;
    (data.properties || []).forEach(pr => per[pr.id] = { name: pr.name, income: 0, expenses: 0, finance: 0 });
    (data.lines || []).forEach(l => {
      const pr = (data.properties || []).find(x => x.id === l.propertyId);
      const cat = CATS.find(c => c.id === l.category);
      if (!pr || !cat) return;
      const share = Math.min(100, Math.max(0, pr.share === '' || pr.share == null ? 100 : n(pr.share))) / 100;
      const v = n(l.amount) * share;
      if (cat.kind === 'income') { add('20', v); income += v; per[pr.id].income += v; }
      else if (cat.kind === 'finance') {
        per[pr.id].finance += v;
        if (pr.type === 'commercial') { add('26', v); expenses += v; per[pr.id].expenses += v; }
        else { add('44', v); resFin += v; }
      } else { add(cat.box, v); expenses += v; per[pr.id].expenses += v; }
    });
    income = p(income); expenses = p(expenses); resFin = p(resFin);
    const useAllowance = !!data.usePropertyAllowance;
    let profit;
    if (useAllowance) {
      const a = Math.min(R.propertyAllowance, income);
      profit = p(income - a); expenses = 0; resFin = 0;
      ['24', '25', '26', '27', '28', '29', '36', '44'].forEach(k => delete boxes[k]);
      boxes['20.1'] = p(a);
    } else profit = p(income - expenses);
    const loss = profit < 0 ? -profit : 0;
    const lossBf = n(data.other && data.other.lossBf);
    const lossUsed = Math.min(Math.max(profit, 0), lossBf);
    const taxable = p(Math.max(profit, 0) - lossUsed);
    return { boxes, per, income, expenses, profit, taxable, loss, lossUsed: p(lossUsed),
      lossCf: p(lossBf - lossUsed + loss), resFin };
  }

  function compute(data) {
    const o = data.other || {};
    const prop = property(data);
    const nonSavings = n(o.pay) + n(o.pension) + n(o.statePension) + n(o.otherIncome) + prop.taxable;
    const savings = n(o.interest), dividends = n(o.dividends);
    const total = nonSavings + savings + dividends;
    const giftGross = n(o.giftAid) / 0.8, pensGross = n(o.pensionRas) / 0.8;
    const ext = giftGross + pensGross;
    const ani = total - ext;
    const pa = Math.max(0, R.pa - Math.max(0, Math.floor((ani - R.taperFrom) / 2)));
    let left = pa;
    const use = v => { const u = Math.min(v, left); left -= u; return v - u; };
    const tNS = use(nonSavings), tS = use(savings), tD = use(dividends);
    const b1 = R.basicBand + ext, b2 = R.additionalFrom + ext;
    const taxableTotal = tNS + tS + tD;
    let pos = 0;
    const slices = [];
    const take = (label, amount, rates) => {
      let rest = amount;
      while (rest > 0.000001) {
        const i = pos < b1 ? 0 : pos < b2 ? 1 : 2;
        const room = i === 0 ? b1 - pos : i === 1 ? b2 - pos : Infinity;
        const a = Math.min(rest, room);
        if (rates[i] !== undefined) slices.push({ label: label + ' ' + ['basic', 'higher', 'additional'][i], amount: p(a), rate: rates[i], tax: a * rates[i] });
        pos += a; rest -= a;
      }
    };
    const nil = (label, amount) => { if (amount > 0) { slices.push({ label, amount: p(amount), rate: 0, tax: 0 }); pos += amount; } };
    take('Non-savings', tNS, [R.basic, R.higher, R.additional]);
    const srs = Math.min(tS, Math.max(0, R.srsLimit - tNS));
    nil('Starting rate for savings', srs);
    const psaMax = taxableTotal > b2 ? 0 : taxableTotal > b1 ? R.psaHigher : R.psaBasic;
    const psa = Math.min(tS - srs, psaMax);
    nil('Personal savings allowance', psa);
    take('Savings', tS - srs - psa, [R.basic, R.higher, R.additional]);
    const da = Math.min(tD, R.divAllow);
    nil('Dividend allowance', da);
    take('Dividends', tD - da, R.div);
    const incomeTax = p(slices.reduce((s, x) => s + x.tax, 0));
    /* Residential finance cost reduction (ITTOIA 2005 s274A-AA) */
    const finAvail = prop.resFin + (data.usePropertyAllowance ? 0 : n(o.financeBf));
    const adjTotal = Math.max(0, tNS);
    const finUsed = Math.max(0, Math.min(finAvail, prop.taxable, adjTotal));
    const reducer = p(Math.min(finUsed * R.basic, incomeTax));
    const finCf = p(finAvail - reducer / R.basic);
    const giftReducer = 0;
    const liability = p(incomeTax - reducer - giftReducer);
    const deducted = n(o.taxPaye) + n(o.taxPension);
    const balance = p(liability - deducted);
    const poaDue = balance > 1000 && deducted < 0.8 * liability;
    const poa = poaDue ? p(balance / 2) : 0;
    return { property: prop, total: p(total), pa, taxableTotal: p(taxableTotal), slices: slices.map(s => ({ ...s, tax: p(s.tax) })),
      incomeTax, reducer, finCf, liability, deducted: p(deducted), balance, poa,
      jan: p(Math.max(balance, 0) + poa), jul: poa };
  }
  const api = { R, CATS, num: n, round2: p, property, compute };
  if (typeof module !== 'undefined') module.exports = api; else root.Tax = api;
})(this);
