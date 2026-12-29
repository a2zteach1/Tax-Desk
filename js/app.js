(function () {
  const $ = s => document.querySelector(s);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = v => (v < 0 ? '-£' : '£') + Math.abs(v).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const uid = () => Math.random().toString(36).slice(2, 9);
  const blank = () => ({ client: { name: '', code: '', utr: '' }, properties: [], lines: [], other: {}, usePropertyAllowance: false, queries: [], keyed: {} });
  const KEY = 'taxdesk-v1';
  let data = blank(), tab = 0, found = [];
  try { data = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {}
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {} };
  const toast = m => { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(t.h); t.h = setTimeout(() => t.hidden = true, 2500); };
  const TABS = ['1 Documents', '2 Client', '3 Properties', '4 Property lines', '5 Other income', '6 Tax estimate', '7 Smart check', '8 Queries', '9 Filing guide'];
  const OTHER = [['pay', 'Employment pay (P60/P45)'], ['taxPaye', 'PAYE tax deducted'], ['pension', 'Private pensions'], ['taxPension', 'Tax deducted from pensions'], ['statePension', 'State Pension (yearly)'], ['interest', 'Bank interest'], ['dividends', 'Dividends'], ['otherIncome', 'Other taxable income'], ['giftAid', 'Gift Aid donations (amount paid)'], ['pensionRas', 'Pension contributions, relief at source (amount paid)'], ['lossBf', 'Property loss brought forward'], ['financeBf', 'Unused finance costs brought forward']];

  const field = (label, path, value, type = 'text') => `<label class="f">${label}<input type="${type}" data-k="${path}" value="${esc(value)}" ${type === 'number' ? 'step="0.01" inputmode="decimal"' : ''}></label>`;
  const options = (list, sel) => list.map(([v, l]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const card = (title, help, body) => `<section class="card"><h2>${title}</h2><p class="help">${help}</p>${body}</section>`;

  const views = [
    () => card('Read client documents', 'PDF, photo, screenshot, Excel, CSV or text. Files are read on this device and not uploaded. Check every suggestion against the document.',
      `<label class="drop"><b>Tap to choose files</b><br>or drop them here<input type="file" id="files" multiple hidden accept=".pdf,.txt,.csv,.xlsx,.xls,image/*"></label>
      <p class="help" style="margin-top:12px">Or paste text (one figure per line):</p><textarea id="paste" rows="5" placeholder="15/07/2025 Landlord insurance £312.40&#10;Bank interest £356.12"></textarea><p><button id="bRead">Read text</button></p>`)
      + (found.length ? card('Suggestions', 'Tick what to add, then choose the property for property lines.',
        `<div class="scroll"><table><tr><th></th><th>Found in document</th><th>Goes to</th><th class="n">Amount</th><th>Sure</th></tr>${found.map((f, i) => `<tr><td><input type="checkbox" data-pick="${i}" ${f.confidence >= 60 ? 'checked' : ''}></td><td>${esc(f.text)}<br><small>${esc(f.source)}</small></td><td>${esc(f.type === 'line' ? Tax.CATS.find(c => c.id === f.category).label : OTHER.find(o => o[0] === f.field)[1])}</td><td class="n">${money(f.amount)}</td><td><span class="tag ${f.confidence < 60 ? 'warn' : ''}">${Math.min(f.confidence, 95)}%</span></td></tr>`).join('')}</table></div>
        <p><label class="f">Property for property lines<select id="target">${options(data.properties.map(p => [p.id, p.name]).concat([['', 'Choose later']]), data.properties[0] && data.properties[0].id)}</select></label></p><button class="primary" id="bAdd">Add ticked</button>`) : ''),
    () => card('Client', 'Saved only in this browser. Use Save to keep a file.', `<div class="grid">${field('Client name', 'client.name', data.client.name)}${field('Client code', 'client.code', data.client.code)}${field('UTR (10 digits)', 'client.utr', data.client.utr)}</div>`),
    () => card('Properties', 'Share is the client\'s percentage.', data.properties.map((p, i) => `<div class="grid" style="margin-bottom:12px">${field('Address', 'properties.' + i + '.name', p.name)}${field('Client share %', 'properties.' + i + '.share', p.share, 'number')}<label class="f">Type<select data-k="properties.${i}.type">${options([['residential', 'Residential'], ['commercial', 'Commercial']], p.type)}</select></label><div><br><button data-del="properties.${i}">Remove</button></div></div>`).join('') + '<button data-add="prop">Add property</button>'),
    () => card('Property lines', 'Full gross amounts (before agent fees). The client share is applied automatically.',
      `<div class="scroll"><table class="lines"><tr><th>Date</th><th>Details</th><th>Property</th><th>Category</th><th>Amount £</th><th>Source</th><th></th></tr>${data.lines.map((l, i) => `<tr><td><input type="date" data-k="lines.${i}.date" value="${esc(l.date)}"></td><td><input data-k="lines.${i}.details" value="${esc(l.details)}"></td><td><select data-k="lines.${i}.propertyId">${options([['', '—']].concat(data.properties.map(p => [p.id, p.name])), l.propertyId)}</select></td><td><select data-k="lines.${i}.category">${options(Tax.CATS.map(c => [c.id, c.label]), l.category)}</select></td><td><input type="number" step="0.01" data-k="lines.${i}.amount" value="${esc(l.amount)}"></td><td><input data-k="lines.${i}.source" value="${esc(l.source)}"></td><td><button data-del="lines.${i}">✕</button></td></tr>`).join('')}</table></div><p><button data-add="line">Add line</button></p>`)
      + card('Totals by property (client share)', '', (() => { const r = Tax.property(data); return `<div class="scroll"><table><tr><th>Property</th><th class="n">Income</th><th class="n">Expenses</th><th class="n">Finance</th></tr>${Object.values(r.per).map(p => `<tr><td>${esc(p.name)}</td><td class="n">${money(p.income)}</td><td class="n">${money(p.expenses)}</td><td class="n">${money(p.finance)}</td></tr>`).join('')}</table></div>`; })()),
    () => card('Other income and reliefs', 'Enter yearly totals for 2025-26.', `<div class="grid">${OTHER.map(([k, l]) => field(l, 'other.' + k, data.other[k], 'number')).join('')}</div><p><label><input type="checkbox" data-k="usePropertyAllowance" ${data.usePropertyAllowance ? 'checked' : ''}> Claim the £1,000 property allowance instead of expenses</label></p>`),
    () => { const r = Tax.compute(data), row = (a, b) => `<tr><td>${a}</td><td class="n">${b}</td></tr>`;
      return card('Tax estimate (internal)', 'England, Wales and NI. Not included: Scottish rates, National Insurance, student loan, capital gains, Child Benefit charge, Marriage Allowance, foreign income.',
        `<div class="grid"><div><small>Balance for the year</small><div class="big">${money(r.balance)}</div></div><div><small>Due 31 January 2027</small><div class="big">${money(r.jan)}</div></div><div><small>Due 31 July 2027</small><div class="big">${money(r.jul)}</div></div></div>
        <table>${row('Property profit (taxable)', money(r.property.taxable))}${row('Total income', money(r.total))}${row('Personal allowance', money(r.pa))}${r.slices.map(s => row(`${esc(s.label)}: ${money(s.amount)} at ${+(s.rate * 100).toFixed(2)}%`, money(s.tax))).join('')}${row('Income tax', money(r.incomeTax))}${row('Less finance cost reduction', money(-r.reducer))}${row('<b>Tax liability</b>', '<b>' + money(r.liability) + '</b>')}${row('Less tax already deducted', money(-r.deducted))}${row('Unused finance costs carried forward', money(r.finCf))}${row('Property loss carried forward', money(r.property.lossCf))}</table>`); },
    () => { const c = Rules.check(data); return card('Smart check', 'Review points. A qualified person must still review the return.', c.length ? `<table>${c.map(x => `<tr><td><span class="tag ${x.level === 'warn' ? 'warn' : ''}">${x.level === 'warn' ? 'Fix' : 'Note'}</span></td><td>${esc(x.text)} ${x.url ? `<a href="${x.url}" target="_blank" rel="noopener">source</a>` : ''}</td></tr>`).join('')}</table>` : '<p>No issues found.</p>'); },
    () => card('Client queries', 'Questions to send the client.', data.queries.map((q, i) => `<p style="display:flex;gap:6px"><input data-k="queries.${i}" value="${esc(q)}"><button data-del="queries.${i}">✕</button></p>`).join('') + '<button data-add="query">Add query</button> <button id="bCopyQ">Copy as message</button>'),
    () => { const g = guide(); return card('Filing guide', 'Copy each figure into your filing software, then tick it. Whole pounds: income rounded down, expenses and tax deducted rounded up. Check box numbers against the official form.',
      g.length ? `<p>${g.filter(x => data.keyed[x.id]).length} of ${g.length} keyed</p><div class="scroll"><table><tr><th></th><th>Where</th><th>Item</th><th class="n">Enter</th><th></th></tr>${g.map(x => `<tr class="${data.keyed[x.id] ? 'done' : ''}"><td><input type="checkbox" data-keyed="${x.id}" ${data.keyed[x.id] ? 'checked' : ''}></td><td>${x.where}</td><td>${x.label}</td><td class="n"><b>${x.value}</b></td><td><button data-copy="${x.value}">Copy</button></td></tr>`).join('')}</table></div><p><button id="bPrint">Print</button></p>` : '<p>Add figures first.</p>'); }
  ];

  function guide() {
    const r = Tax.compute(data), o = data.other, out = [];
    const push = (where, label, v, up) => { v = Tax.num(v); if (v) out.push({ id: (where + label).replace(/\W/g, ''), where, label, value: up ? Math.ceil(v) : Math.floor(v) }); };
    const labels = { '20': 'Total rents', '20.1': 'Property income allowance', '24': 'Rent, rates, insurance, ground rents', '25': 'Repairs and maintenance', '26': 'Non-residential finance costs', '27': 'Legal, management, professional', '28': 'Services and wages', '29': 'Other expenses', '36': 'Replacing domestic items', '44': 'Residential finance costs' };
    Object.keys(labels).forEach(k => push('SA105 box ' + k, labels[k], r.property.boxes[k], k !== '20'));
    if (!data.usePropertyAllowance) push('SA105 box 45', 'Finance costs brought forward', o.financeBf, true);
    push('SA102 Employment', 'Pay', o.pay); push('SA102 Employment', 'Tax taken off pay', o.taxPaye, true);
    push('SA100 pensions', 'State Pension', o.statePension); push('SA100 pensions', 'Other pensions', o.pension); push('SA100 pensions', 'Tax taken off pensions', o.taxPension, true);
    push('SA100 interest', 'UK bank interest', o.interest); push('SA100 dividends', 'Dividends', o.dividends);
    push('SA100 other income', 'Other taxable income', o.otherIncome);
    push('SA100 reliefs', 'Pension payments, relief at source (gross)', Tax.num(o.pensionRas) / 0.8, true); push('SA100 charity', 'Gift Aid payments (amount paid)', o.giftAid, true);
    return out;
  }

  function render() {
    $('#nav').innerHTML = TABS.map((t, i) => `<button data-tab="${i}" class="${i === tab ? 'on' : ''}">${t}</button>`).join('');
    $('#main').innerHTML = views[tab]();
    persist();
  }

  const loadScript = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Could not download the reader. Check your internet.')); document.head.appendChild(s); });
  async function ocr(img) {
    if (!window.Tesseract) await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js');
    return (await Tesseract.recognize(img, 'eng')).data.text;
  }
  async function textOf(file) {
    if (file.type.startsWith('image/')) return ocr(file);
    if (/\.pdf$/i.test(file.name)) {
      if (!window.pdfjsLib) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
      let all = '';
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n), rows = {};
        (await page.getTextContent()).items.forEach(it => { const y = Math.round(it.transform[5]); (rows[y] = rows[y] || []).push(it); });
        let text = Object.keys(rows).sort((a, b) => b - a).map(y => rows[y].sort((a, b) => a.transform[4] - b.transform[4]).map(i => i.str).join(' ')).join('\n');
        if (!text.trim()) { const vp = page.getViewport({ scale: 2 }), cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height; await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise; text = await ocr(cv); }
        all += text + '\n';
      }
      return all;
    }
    if (/\.xlsx?$/i.test(file.name)) { const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true }); return wb.SheetNames.map(n => XLSX.utils.sheet_to_csv(wb.Sheets[n], { FS: ' ', dateNF: 'yyyy-mm-dd' })).join('\n'); }
    return file.text();
  }
  async function readFiles(files) {
    found = [];
    for (const f of files) {
      toast('Reading ' + f.name + '…');
      try { found = found.concat(Reader.read(await textOf(f), f.name)); } catch (e) { alert(f.name + ': ' + e.message); }
    }
    render(); toast(found.length + ' figures found');
  }

  function excel() {
    if (!window.XLSX) return alert('Excel library not loaded. Check your internet and reload.');
    const wb = XLSX.utils.book_new(), r = Tax.compute(data);
    const sheet = (name, rows, widths) => { const s = XLSX.utils.aoa_to_sheet(rows); s['!cols'] = widths.map(w => ({ wch: w })); XLSX.utils.book_append_sheet(wb, s, name); return s; };
    const lines = data.lines.map((l, i) => { const p = data.properties.find(x => x.id === l.propertyId), c = Tax.CATS.find(c => c.id === l.category), share = p ? (p.share === '' ? 100 : Tax.num(p.share)) : 0;
      return [l.date, l.details, p ? p.name : '', c.label, Tax.num(l.amount), share / 100, { t: 'n', f: `E${i + 2}*F${i + 2}`, v: Tax.num(l.amount) * share / 100 }, l.source]; });
    sheet('Lines', [['Date', 'Details', 'Property', 'Category', 'Full amount', 'Share', 'Client amount', 'Source'], ...lines], [12, 40, 24, 36, 14, 8, 14, 30]);
    const last = Math.max(2, lines.length + 1);
    sheet('Property summary', [['Category', 'Client total'], ...Tax.CATS.map(c => [c.label, { t: 'n', f: `SUMIF(Lines!D2:D${last},"${c.label}",Lines!G2:G${last})`, v: lines.filter(l => l[3] === c.label).reduce((s, l) => s + l[6].v, 0) }])], [40, 16]);
    sheet('Tax estimate', [['Client', data.client.name], ['UTR', data.client.utr], ['Tax year', Tax.R.year], [], ['Property profit', r.property.taxable], ['Total income', r.total], ['Personal allowance', r.pa], ...r.slices.map(s => [s.label + ' @ ' + (s.rate * 100).toFixed(2) + '%', s.tax]), ['Income tax', r.incomeTax], ['Finance cost reduction', -r.reducer], ['Liability', r.liability], ['Tax deducted', -r.deducted], ['Balance', r.balance], ['Payment on account (each)', r.poa]], [40, 18]);
    sheet('Filing guide', [['Where', 'Item', 'Enter'], ...guide().map(x => [x.where, x.label, x.value])], [22, 44, 12]);
    sheet('Review points', [['Level', 'Point', 'Source'], ...Rules.check(data).map(x => [x.level, x.text, x.url || ''])], [8, 90, 60]);
    sheet('Queries', [['Query'], ...data.queries.map(q => [q])], [90]);
    XLSX.writeFile(wb, (data.client.code || 'client').replace(/[^\w-]/g, '') + '-SA-working-2025-26.xlsx');
  }

  function demo() {
    const a = uid(), b = uid();
    const l = (propertyId, date, details, category, amount) => ({ propertyId, date, details, category, amount, source: 'Demo document' });
    data = Object.assign(blank(), { client: { name: 'Mr James Sample', code: 'DEM001', utr: '1234567890' },
      properties: [{ id: a, name: 'Flat 4, Sample Court', share: 100, type: 'residential' }, { id: b, name: '12 Example Road', share: 50, type: 'residential' }],
      lines: [l(a, '2025-09-30', 'Rent Apr-Sep', 'rent', 7500), l(a, '2026-03-31', 'Rent Oct-Mar', 'rent', 7500), l(a, '2025-09-30', 'Agent fee', 'legal', 900), l(a, '2025-07-15', 'Landlord insurance', 'rates', 312.4), l(a, '2025-09-02', 'Boiler pump repair', 'repairs', 240), l(a, '2025-11-12', 'Replacement fridge', 'domestic', 329), l(a, '2026-04-05', 'Mortgage interest', 'finance', 3120), l(b, '2026-04-05', 'Rent for year', 'rent', 11400), l(b, '2026-04-05', 'Agent fees', 'legal', 1140), l(b, '2025-08-22', 'Roof tiles', 'repairs', 460)],
      other: { pay: 32000, taxPaye: 3886, interest: 1356.12, dividends: 900 }, queries: ['Please send the mortgage interest certificate for 2025-26.'] });
    tab = 5; render();
  }

  const setPath = (path, v) => { const k = path.split('.'), last = k.pop(); k.reduce((o, x) => o[x], data)[last] = v; };
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.k) { setPath(t.dataset.k, t.type === 'checkbox' ? t.checked : t.value); persist(); if (tab === 3 && !/details|source/.test(t.dataset.k)) render(); }
    else if (t.dataset.keyed) { data.keyed[t.dataset.keyed] = t.checked; render(); }
    else if (t.id === 'files') readFiles([...t.files]);
    else if (t.id === 'fOpen' && t.files[0]) t.files[0].text().then(s => { const j = JSON.parse(s); if (!Array.isArray(j.lines) || !Array.isArray(j.properties) || !j.client) throw new Error();
      const safe = v => /^[\w-]*$/.test(v || '') ? v : uid(); j.properties.forEach(p => p.id = safe(p.id)); j.lines.forEach(l => l.propertyId = safe(l.propertyId));
      data = Object.assign(blank(), j); tab = 1; render(); toast('Client opened'); }).catch(() => alert('This is not a TaxDesk file.')).finally(() => t.value = '');
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.tab) { tab = +d.tab; render(); }
    else if (d.del) { const k = d.del.split('.'); data[k[0]].splice(+k[1], 1); render(); }
    else if (d.add === 'prop') { data.properties.push({ id: uid(), name: 'Property ' + (data.properties.length + 1), share: 100, type: 'residential' }); render(); }
    else if (d.add === 'line') { data.lines.push({ date: '', details: '', propertyId: (data.properties[0] || {}).id || '', category: 'rent', amount: '', source: '' }); render(); }
    else if (d.add === 'query') { data.queries.push(''); render(); }
    else if (d.copy) navigator.clipboard.writeText(d.copy).then(() => toast('Copied ' + d.copy), () => toast('Copy not allowed here'));
    else if (b.id === 'bRead') { found = Reader.read($('#paste').value, 'Pasted text'); render(); toast(found.length + ' figures found'); }
    else if (b.id === 'bAdd') {
      const pid = $('#target').value; let n = 0;
      document.querySelectorAll('[data-pick]:checked').forEach(c => { const f = found[+c.dataset.pick]; n++;
        if (f.type === 'line') data.lines.push({ date: f.date, details: f.text, propertyId: pid, category: f.category, amount: f.amount, source: f.source });
        else data.other[f.field] = Tax.round2(Tax.num(data.other[f.field]) + f.amount); });
      found = []; render(); toast(n + ' figures added');
    }
    else if (b.id === 'bCopyQ') navigator.clipboard.writeText('Hello ' + data.client.name + ',\n\nPlease can you help with these:\n' + data.queries.filter(Boolean).map((q, i) => (i + 1) + '. ' + q).join('\n') + '\n\nThank you').then(() => toast('Copied'), () => toast('Copy not allowed here'));
    else if (b.id === 'bPrint') window.print();
    else if (b.id === 'bDemo') { if (!data.lines.length || confirm('Replace the current client with demo data?')) demo(); }
    else if (b.id === 'bNew') { if (confirm('Clear this client? Save first if needed.')) { data = blank(); found = []; tab = 1; render(); } }
    else if (b.id === 'bXlsx') excel();
    else if (b.id === 'bSave') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })); a.download = (data.client.code || 'client').replace(/[^\w-]/g, '') + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
  });
  ['dragover', 'drop'].forEach(n => document.addEventListener(n, e => { e.preventDefault(); if (n === 'drop' && e.dataTransfer.files.length) { tab = 0; readFiles([...e.dataTransfer.files]); } }));
  render();
})();
