/*
 * HAKA recorder v2 (mode offline): tempel di Console halaman running trade, SEBELUM jam 09:00.
 * Membaca baris BARU yang masuk ke tabel #running-trade dan menyimpannya di memori halaman.
 * TIDAK membuat request jaringan apa pun (tidak ke Stockbit, tidak ke localhost).
 * Data diunduh jadi file CSV dengan hakaDownload().
 *
 * Perintah di Console:
 *   hakaStatus()    -> statistik
 *   hakaDownload()  -> unduh semua baris yang sudah terekam jadi CSV, lalu kosongkan memori
 *   hakaStop()      -> berhenti merekam (data di memori tetap ada sampai diunduh)
 *   hakaLive()      -> (opsional, hanya jika browser mengizinkan localhost) kirim ke haka_server.py
 *
 * Jangan scroll tabel, jangan refresh halaman selama merekam (refresh = data di memori hilang).
 * Unduh juga saat istirahat siang dan sesudah 15:50 supaya aman.
 */
(() => {
  if (window.__hakaRec) { console.warn('Perekam sudah jalan. Ketik hakaStop() dulu.'); return; }

  const SERVER   = 'http://localhost:8000/trade';
  const MAX_AGE  = 300;     // detik: abaikan baris yang jamnya jauh dari jam komputer (data lama dari scroll)
  const BEAT_MS  = 30000;
  const WARN_AT  = 700000;  // peringatan kalau memori terlalu banyak baris

  const root = document.querySelector('#running-trade');
  const tbody = root && root.querySelector('tbody');
  if (!tbody) { console.error('Tabel #running-trade tidak ketemu. Buka halaman running trade dulu.'); return; }

  const heads = [...root.querySelectorAll('thead th')].map(x => x.innerText.trim().toLowerCase());
  const I = {};
  for (const k of ['time', 'code', 'price', 'action', 'lot', 'buyer', 'seller', 'market']) I[k] = heads.indexOf(k);
  const missing = ['time', 'code', 'price', 'action', 'lot', 'market'].filter(k => I[k] < 0);  // buyer/seller opsional
  if (missing.length) { console.error('Kolom tidak ketemu:', missing, '| header yang ada:', heads); return; }

  const HEADER = 'ts,ticker,price,lot,side,board,buyer,seller';
  const num = s => parseFloat(String(s).replace(/,/g, ''));
  const nowSec = () => { const d = new Date(); return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds(); };
  const seen = new WeakSet();
  let lines = [], liveBuf = [], live = false, flushing = false;
  const st = { seen: 0, saved: 0, old: 0, bad: 0, sent: 0, failed: 0, lastRow: '-', lastRowAt: Date.now(), lastErr: '' };

  function parse(tr) {
    const c = tr.cells;
    if (!c || c.length <= Math.max(...Object.values(I))) return null;
    const tm = c[I.time].innerText.trim();
    const p = tm.split(':').map(Number);
    if (p.length !== 3 || p.some(isNaN)) return null;
    const price = num(c[I.price].innerText.trim().split(/\s+/)[0]);   // "116 (-0.85%)" -> 116
    const lot = num(c[I.lot].innerText);
    if (!(price > 0) || !(lot > 0)) return null;
    const a = c[I.action].innerText.trim().toLowerCase();
    return {
      row: { ts: tm, ticker: c[I.code].innerText.trim(), price, lot,
             side: a === 'buy' ? 'B' : a === 'sell' ? 'S' : '',
             board: c[I.market].innerText.trim() || 'RG',
             buyer: I.buyer >= 0 ? c[I.buyer].innerText.trim() : '',
             seller: I.seller >= 0 ? c[I.seller].innerText.trim() : '' },
      sec: p[0] * 3600 + p[1] * 60 + p[2],
    };
  }

  const q = s => '"' + String(s).replace(/"/g, '""') + '"';
  const toLine = r => [r.ts, r.ticker, r.price, r.lot, r.side, r.board, r.buyer, r.seller].map(q).join(',');

  function take(tr, retry) {
    const r = parse(tr);
    if (!r) {                                   // isi sel kadang terisi sesaat setelah baris dibuat
      if (retry) setTimeout(() => take(tr, false), 60); else st.bad++;
      return;
    }
    if (Math.abs(r.sec - nowSec()) > MAX_AGE) { st.old++; return; }
    st.saved++; st.lastRow = r.row.ts; st.lastRowAt = Date.now();
    lines.push(toLine(r.row));
    if (live) liveBuf.push(r.row);
  }

  const obs = new MutationObserver(muts => {
    for (const m of muts) for (const n of m.addedNodes) {
      if (n.nodeType !== 1 || n.tagName !== 'TR' || seen.has(n)) continue;
      seen.add(n); st.seen++;
      take(n, true);
    }
  });
  obs.observe(tbody, { childList: true });

  async function flush() {                      // hanya aktif setelah hakaLive()
    if (!live || flushing || !liveBuf.length) return;
    flushing = true;
    const batch = liveBuf.splice(0, liveBuf.length);
    try {
      const res = await fetch(SERVER, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(batch) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      st.sent += batch.length; st.lastErr = '';
    } catch (e) {
      st.failed += batch.length; st.lastErr = String(e);
      live = false; liveBuf = [];               // berhenti mencoba: data tetap aman di memori untuk diunduh
      console.warn('[HAKA] kirim ke server gagal, kembali ke mode offline. Data tetap tersimpan, unduh dengan hakaDownload().');
    }
    flushing = false;
  }

  const t1 = setInterval(flush, 2000);
  const t2 = setInterval(() => {
    const clock = nowSec();
    const open = clock >= 9 * 3600 + 5 * 60 && clock <= 15 * 3600 + 50 * 60;
    const quiet = (Date.now() - st.lastRowAt) / 1000;
    console.log(`[HAKA] ${live ? 'live' : 'offline'} | dilihat ${st.seen} | di memori ${lines.length} | lama ${st.old} | rusak ${st.bad} | baris terakhir ${st.lastRow}`);
    if (open && quiet > 60) console.warn(`[HAKA] ${Math.round(quiet)} detik tanpa baris baru. Koneksi Stockbit mungkin putus: cek tabel (akan ada celah data).`);
    if (lines.length > WARN_AT) console.warn('[HAKA] Memori hampir penuh. Ketik hakaDownload() sekarang.');
  }, BEAT_MS);

  window.__hakaRec = true;
  window.hakaStatus = () => ({ ...st, dimemori: lines.length, mode: live ? 'live' : 'offline' });
  window.hakaCsv = () => [HEADER, ...lines].join('\n');
  window.hakaDownload = () => {
    if (!lines.length) { console.log('[HAKA] belum ada baris di memori'); return; }
    const parts = [HEADER + '\n'];
    for (let i = 0; i < lines.length; i += 50000) parts.push(lines.slice(i, i + 50000).join('\n') + '\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(parts, { type: 'text/csv' }));
    const d = new Date(), p = n => String(n).padStart(2, '0');
    a.download = `rekaman_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.csv`;
    a.click();
    console.log('[HAKA] ' + lines.length + ' baris diunduh ke folder Downloads, memori dikosongkan');
    lines = [];
  };
  window.hakaLive = async () => {               // OPSIONAL. Di Safari + Stockbit ini diperkirakan gagal.
    try {
      const r = await fetch(SERVER, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '[]' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      live = true; console.log('[HAKA] mode live aktif');
    } catch (e) { console.error('[HAKA] tidak bisa terhubung ke server lokal:', String(e)); }
  };
  window.hakaStop = () => {
    obs.disconnect(); clearInterval(t1); clearInterval(t2); window.__hakaRec = false;
    console.log('[HAKA] berhenti. ' + lines.length + ' baris masih di memori: ketik hakaDownload() untuk menyimpan.');
  };

  console.log('[HAKA] perekam aktif (mode offline, tanpa request jaringan). Header terbaca:', heads.join(', '));
})();
