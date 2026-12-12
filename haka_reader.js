/*
 * HAKA Reader: jendela PEMBACA orderbook tambahan. Tempel di Console jendela/tab Stockbit Terminal LAIN
 * (layout multi-orderbook berisi saham berbeda). Jendela ini tidak trading, hanya membaca orderbook 4x per detik
 * dan mengirimnya ke jendela utama (yang menjalankan HAKA Live) lewat BroadcastChannel. Tidak ada request jaringan.
 *
 * Penting: jendela pembaca harus KELIHATAN di layar (boleh kecil / di monitor lain). Tab yang tersembunyi
 * diperlambat Safari, sehingga datanya terlambat. Berhenti: hakaReaderStop()
 */
(() => {
  if (window.__hakaReader) { console.warn('[HAKA Reader] sudah jalan'); return; }
  window.__hakaReader = true;
  const id = Math.random().toString(36).slice(2, 6);
  const num = s => { const v = parseFloat(String(s).replace(/,/g, '')); return isNaN(v) ? null : v; };
  const ok = s => /^[A-Z]{4}(-[A-Z0-9]{1,4})?$/.test(s);
  const cache = new WeakMap();
  function tickerOf(ob) {
    const c = cache.get(ob);
    if (c && Date.now() - c.ms < 3000) return c.code;
    let code = null;
    const w = ob.closest('.react-grid-item');
    if (w) {
      for (const h of w.querySelectorAll('h1,h2,h3')) { const v = h.textContent.trim(); if (ok(v)) { code = v; break; } }
      if (!code) for (const im of w.querySelectorAll('img[alt]')) { const v = im.getAttribute('alt').trim(); if (ok(v)) { code = v; break; } }
    }
    cache.set(ob, { code, ms: Date.now() });
    return code;
  }
  const bc = new BroadcastChannel('haka-ob');
  const badge = document.createElement('div');
  Object.assign(badge.style, { position: 'fixed', right: '10px', bottom: '10px', zIndex: '2147483647', background: 'rgba(11,15,12,.92)', color: '#F2B544',
    font: '12px -apple-system,system-ui,sans-serif', padding: '6px 10px', borderRadius: '8px', border: '1px solid #5A4A22' });
  document.body.appendChild(badge);
  let stopped = false, timer = null, sent = 0;
  function loop() {
    if (stopped) return;
    const seen = [];
    for (const ob of document.querySelectorAll('[id^="orderbook-table-tab-"]')) {
      const code = tickerOf(ob);
      if (!code || seen.includes(code)) continue;
      const o = { lv0: null, freqs: [], bids: [], offs: [] };
      for (const row of ob.querySelectorAll('.price-row')) {
        const c = row.children;
        if (c.length < 8) continue;
        const tx = k => c[k].textContent.trim(), v = k => num(tx(k));
        const dash = k => /^[-\u2013\u2014]?$/.test(tx(k));   // frekuensi '-' = baris pre-close, tidak dibaca
        const fb = v(0), bq = v(2), bp = v(3), op = v(4), oq = v(5), fo = v(7);
        if (!dash(0) && o.bids.length < 10 && bp > 0 && bq > 0) { o.bids.push({ px: bp, lot: bq, fq: fb || 0 }); if (fb > 0) o.freqs.push(fb); }
        if (!dash(7) && o.offs.length < 10 && op > 0 && oq > 0) { o.offs.push({ px: op, lot: oq, fq: fo || 0 }); if (fo > 0) o.freqs.push(fo); }
      }
      if (o.bids.length && o.offs.length) { const b0 = o.bids[0], o0 = o.offs[0]; o.lv0 = { bid: b0.px, bl: b0.lot, fb: b0.fq, off: o0.px, ol: o0.lot, fo: o0.fq }; }
      if (o.lv0) { bc.postMessage({ code, o, win: id }); seen.push(code); sent++; }
    }
    badge.textContent = `HAKA Reader ${id}: ${seen.length} orderbook → jendela utama` + (document.hidden ? ' (TERSEMBUNYI: data lambat)' : '');
    timer = setTimeout(loop, 250);
  }
  window.hakaReaderStop = () => { stopped = true; clearTimeout(timer); bc.close(); badge.remove(); window.__hakaReader = false; console.log('[HAKA Reader] berhenti'); };
  loop();
  console.log('[HAKA Reader] jalan. Orderbook di jendela ini dikirim ke jendela HAKA Live utama.');
})();
