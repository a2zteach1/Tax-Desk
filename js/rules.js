/* Smart check: review points with the authority behind each one. */
(function (root) {
  const Tax = typeof module !== 'undefined' ? require('./tax.js') : root.Tax;
  const ITTOIA = 'https://www.legislation.gov.uk/ukpga/2005/5/section/';
  function check(data) {
    const out = [], r = Tax.compute(data), o = data.other || {}, lines = data.lines || [], props = data.properties || [];
    const add = (level, text, url) => out.push({ level, text, url });
    if (!(data.client && data.client.name)) add('warn', 'Client name is missing.');
    if (data.client && data.client.utr && !/^\d{10}$/.test(data.client.utr.replace(/\s/g, ''))) add('warn', 'UTR should be 10 digits.');
    const seen = {};
    lines.forEach((l, i) => {
      const row = 'Line ' + (i + 1) + ' (' + (l.details || 'no details') + '): ';
      const key = [l.propertyId, l.date, Tax.num(l.amount), l.category].join('|');
      if (seen[key]) add('warn', row + 'looks like a repeat of line ' + seen[key] + '.'); else seen[key] = i + 1;
      if (!l.date) add('note', row + 'no date.');
      else if (l.date < Tax.R.from || l.date > Tax.R.to) add('warn', row + 'date is outside the 2025-26 tax year. Check the accounting basis.');
      if (!l.source) add('note', row + 'no source document.');
      if (!props.some(p => p.id === l.propertyId)) add('warn', row + 'no property chosen, so it is NOT counted.');
      if (l.category === 'repairs' && Tax.num(l.amount) >= 2500) add('note', row + 'large repair. Check it is not a capital improvement.', 'https://www.gov.uk/hmrc-internal-manuals/property-income-manual/pim2020');
    });
    if (r.property.boxes['44']) add('note', 'Residential finance costs are not deducted from profit. Relief is a 20% tax reduction (box 44).', ITTOIA + '274A');
    props.forEach(p => { if (Tax.num(p.share) < 100 && p.share !== '') add('note', p.name + ': jointly owned at ' + p.share + '%. Married or civil partners living together are taxed 50:50 unless a Form 17 declaration applies.', 'https://www.legislation.gov.uk/ukpga/2007/3/section/836'); });
    if (r.property.income > 0 && r.property.expenses + r.property.resFin < Tax.R.propertyAllowance && !data.usePropertyAllowance) add('note', 'Expenses are below £1,000. The property allowance may give a better result.', 'https://www.gov.uk/guidance/tax-free-allowances-on-property-and-trading-income');
    if (r.property.loss) add('note', 'Property loss of £' + r.property.loss.toFixed(2) + ' carries forward against future property profits.');
    if (Tax.num(o.pay) && !Tax.num(o.taxPaye)) add('note', 'Employment pay entered but no PAYE tax. Check the P60 or P45.');
    if (r.total - Tax.num(o.giftAid) / 0.8 > 60000) add('note', 'Income is over £60,000. Ask about Child Benefit (High Income Child Benefit Charge is not calculated here).', 'https://www.gov.uk/child-benefit-tax-charge');
    if (r.poa) add('note', 'Payments on account are due: £' + r.poa.toFixed(2) + ' on 31 January and 31 July.', 'https://www.gov.uk/understand-self-assessment-bill/payments-on-account');
    return out;
  }
  const api = { check };
  if (typeof module !== 'undefined') module.exports = api; else root.Rules = api;
})(this);
