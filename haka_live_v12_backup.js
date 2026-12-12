/*
 * HAKA Live v11: jalan SEPENUHNYA di dalam halaman Stockbit (running trade + orderbook di halaman yang sama).
 *
 * BARU di v12 (file tetap bernama haka_live_v11.js supaya cara ganti aturan tidak berubah):
 *  1. RADAR semua saham dari Running Trade All Stocks: paling ramai, lonjakan transaksi, breakout / mau breakout,
 *     sedang disupport, rally. Batasi ke daftar saham: hakaSet('universe', 'BBCA,BBRI,...'); '' = semua.
 *  2. Tombol "Dashboard": membuka jendela dashboard penuh yang diisi live tiap detik dari tab ini.
 *  3. Tombol "Notif": pop-up macOS untuk BELI, KELUAR, indikasi rally, auto stop/start.
 *  4. Orderbook dari jendela lain: tempel haka_reader.js di jendela Stockbit Terminal tambahan.
 *
 * BARU di v11:
 *  1. Bisa membaca Stockbit TERMINAL (terminal.stockbit.com, layout Multi-orderbook + Running Trade) selain halaman lama.
 *  2. ATURAN BISA DIGANTI SAAT JALAN. Pasang haka_loader.js sekali; tiap kali file ini berubah, loader menghentikan versi lama dan
 *     menjalankan versi baru. Posisi, antrean, riwayat, jurnal (localStorage) DAN memori jangka pendek (orderbook 70 dtk terakhir,
 *     indikasi rally, HAKI yang sedang dipantau, breakout, dll. di window.__hakaMem) tetap utuh, jadi tidak perlu pemanasan ulang.
 *  3. Versi aturan tercatat di tiap transaksi dan jurnal (ver), jadi hakaStats().perVersi membandingkan aturan lama vs baru.
 *  4. hakaSet('stopPct', 2): ubah satu angka cfg dan simpan, tetap berlaku setelah aturan diganti. hakaSet() = lihat semua override,
 *     hakaUnset('stopPct') = kembali ke angka di file. hakaMemReset() = buang memori jangka pendek (posisi tetap).
 * Tidak ada request jaringan, tidak ada server. Paper trading saja, tidak ada order sungguhan.
 *
 * BARU di v5:
 *  1. Take profit bertahap: HAKI (setelah rally) -> pantau bid 10 detik. Bid diisi lagi = HOLD. Bid tidak diisi lagi =
 *     SIAGA; take profit baru terjadi saat offer ditebali DAN HAKI terjadi lagi.
 *  2. Cut manual: tombol Cut per posisi (klik 2x), Cut semua, atau hakaCut('BBCA') / hakaCutAll().
 *  3. Rotasi saat slot penuh: kalau ada saham yang offer-nya dimakan penuh lalu bid langsung ditebali, posisi dengan rugi
 *     terdalam di-cut dan diganti saham itu.
 *  4. Pasang ulang cepat setelah refresh: script menyimpan dirinya. Setelah refresh cukup ketik eval(localStorage.hakaSrc)
 *     di Console, atau klik bookmark. Juga menunggu tabel muncul sendiri, dan menjaga selisih jam running trade vs WIB.
 *  5. Filter frekuensi (indikasi whale): bid tebal tapi frekuensi besar + offer tipis frekuensi kecil = dihindari;
 *     offer tebal frekuensi kecil = dihindari; setelah offer dimakan, bid tebal harus berfrekuensi kecil.
 *
 * BARU di v10: HAKA menit terakhir TIDAK bergantung waktu. Selama indikasi rally aktif, beli saat lot offer saat ini tersisa <= 20% dari
 *  puncaknya sejak harga itu jadi offer terbaik, DAN pembeli dominan (beli >= 60% dari transaksi saham itu sejak itu, dan bid tidak disiram).
 *  Indikasi rally tidak kedaluwarsa oleh waktu; batal hanya jika bid turun di bawah level indikasi.
 *
 * BARU di v9: HAKA dan HAKI didefinisikan dari PERUBAHAN LOT DI ORDERBOOK, bukan dari baris Running Trade.
 *  HAKA = lot di satu level offer turun >= 90% dari puncaknya dalam <= 3 dtk (dimakan atau dicabut, tidak dibedakan). HAKI simetris di bid.
 *  INDIKASI RALLY = offer dihabisi, lalu harga itu jadi bid dengan >= 10.000 lot (per saham bisa diatur) dalam <= 20 dtk, bukan order ritel.
 *  ENTRY = HAKA menit terakhir: offer berikutnya tergerus >= 90% dalam <= 10 dtk tapi belum habis -> beli di harga itu.
 *
 * BARU di v8: (1) setelah breakout, retest dinilai dari dominasi pembeli vs penjual (tidak buru-buru); HAKI harus relatif besar DAN sering;
 *  take profit saat bid tidak diisi + offer ditebali + HAKI menyapu ke harga berikutnya. (2) AUTO STOP/START trade dari arus jual/beli seluruh pasar +
 *  watchlist. (3) INDIKASI RALLY: offer pertama dimakan habis lalu bid ditebali; HAKA menit terakhir hanya untuk saham berindikasi rally.
 *  (4) antri bid saat bid tipis DIHAPUS, beli langsung setelah offer pindah DIHAPUS. (5) antri bid hanya di DEMAND ZONE setelah masif sell.
 *
 * BARU di v7: JURNAL SINYAL + PELACAKAN BAYANGAN. Setiap sinyal masuk (diambil maupun ditolak) dan setiap HAKI pada posisi yang dipegang dicatat
 *  beserta fiturnya, lalu harganya dilacak 1/5/15 menit. Hanya mengamati, tidak mengubah keputusan. Hasil tiap transaksi juga mencatat MFE/MAE.
 *  Console: hakaJournalStats(), hakaJournalExport() (atau 'csv'), hakaJournal(), hakaJournalWipe('ya')
 *
 * BARU di v6: sinyal/entry/stop hanya 09:00-15:50 (di luar itu nilai posisi = harga transaksi terakhir/penutupan); level besar di orderbook
 *  (resistance offer, support bid); BREAKOUT resistance = HOLD dan HAKI diabaikan sampai RETEST jebol (lalu keluar); setelah SUPPORT jebol
 *  entry ditahan sampai ada yang menampung (bid diisi terus + bukan order ritel).
 *
 * Pasang pertama kali: tempel di Console halaman Orderbook (yang ada Running Trade di kanan). Pakai SATU tab saja.
 * Console: hakaCfg, hakaReport(), hakaStats(), hakaTrading(true/false), hakaCut('KODE'), hakaCutAll(), hakaExport(),
 *          hakaImport(), hakaWipe('ya'), hakaStop()
 */
(() => {
  function HAKA() {
    if (window.__hakaLive) { console.warn('HAKA Live sudah jalan. Ketik hakaStop() dulu.'); return; }
    let tries = 0;
    function termRT() {                            // v11: Running Trade di Stockbit Terminal
      const h = document.querySelector('.running-trade-header');
      if (!h) return null;
      const hrow = h.firstElementChild || h;
      const heads = [...hrow.children].filter(x => !x.classList.contains('column-gap')).map(x => x.textContent.trim().toLowerCase());
      const I = {};
      for (const k of ['time', 'code', 'price', 'action', 'lot', 'market']) I[k] = heads.indexOf(k);
      if (Object.values(I).some(v => v < 0)) return null;
      return { h, box: h.parentElement, heads, I };
    }
    const boot = () => {                           // tunggu tabel muncul (berguna setelah refresh / halaman lambat)
      const tm = termRT();                         // v11: Stockbit Terminal (grid div)
      if (tm) { start(null, null, tm.heads, tm.I, tm); return; }
      const root0 = document.querySelector('#running-trade');
      const tbody = root0 && root0.querySelector('tbody');
      const heads = root0 ? [...root0.querySelectorAll('thead th')].map(x => x.innerText.trim().toLowerCase()) : [];
      const I = {};
      for (const k of ['time', 'code', 'price', 'action', 'lot', 'market']) I[k] = heads.indexOf(k);
      if (!(tbody && heads.length && Object.values(I).every(v => v >= 0))) {
        if (++tries > 240) { console.error('Tabel Running Trade tidak ketemu setelah menunggu 2 menit. Header terbaca:', heads); return; }
        if (tries === 1) console.log('[HAKA] menunggu tabel Running Trade muncul...');
        setTimeout(boot, 500); return;
      }
      start(root0, tbody, heads, I, null);
    };
    boot();

    function start(root0, tbody, heads, I, term) {
      const VER = 'v12' + (window.__hakaSrcTag ? '-' + window.__hakaSrcTag : '');
      const cfg = window.hakaCfg = {
        hakaPct: 60, hakiPct: 80, convHaka: 30,
        obMinValue: 1e7,                          // nilai agresif minimal (Rp). 0 = mati
        stopPct: 3,                               // risiko per transaksi
        rallyPct: 1,                              // HAKI pertama baru diproses kalau untung >= 1% (diukur sebelum siraman)
        hakiWatch: 10,                            // detik memantau bid setelah HAKI; setelah itu bid dianggap tidak diisi lagi
        bidRefillBack: 0.5,                       // bid dianggap diisi lagi kalau lot di harga sama >= 50% dari sebelum disiram (atau bid naik)
        armedTimeout: 300,                        // detik: masa siaga take profit; lewat itu kembali normal
        manageWhenStopped: true,
        win: 5, refillPct: 0.5, bidBuildPct: 0.5,
        thickRatio: 1.5, thickMinValue: 5e7, queueTimeout: 60,
        freqHigh: 1.5, freqLow: 0.7,              // frekuensi "besar" >= 1,5x dan "kecil" <= 0,7x median frekuensi level orderbook
        avoidWhaleOffer: true,                    // hindari entry kalau offer tebal berfrekuensi kecil (whale jualan)
        rotateOnlyIfLoss: true, rotateMinHaka: 100,   // rotasi slot penuh: hanya jika ada posisi rugi, dan offer dimakan >= 100%
        maxLagSec: 10,                            // entry baru dihentikan kalau running trade tertinggal > 10 detik dari jam WIB
        tradeFrom: 9 * 3600, tradeUntil: 15 * 3600 + 50 * 60,   // sinyal, entry, dan stop hanya 09:00:00-15:50:00 (di luar itu orderbook indikatif)
        majorLevel: 5, minorLevel: 2, levelMinValue: 5e7,       // level besar: lot >= 5x median sisi itu (major) atau >= 2x (minor), nilai >= Rp50 juta
        retestTol: 1, breakoutHold: 600,                         // retest jebol: bid <= level - 1 tick; masa breakout 600 detik
        requireRally: true,                       // HAKA menit terakhir hanya untuk saham dengan INDIKASI RALLY (false = matikan syarat ini)
        eatLookback: 15, lastMinLookback: 30,     // v9: penurunan diukur terhadap puncak lot level itu dalam 15 dtk (dihabisi) / 30 dtk (menit terakhir), supaya gerusan pelan tidak dihitung sekejap
        lmRemainPct: 20, lmBuyShare: 0.6,          // v10: HAKA menit terakhir saat sisa lot offer <= 20% dari puncaknya dan transaksi beli >= 60% (pembeli dominan)
        eatWin: 3, lastMinPct: 90, lastMinWin: 10,   // v9: level dianggap dihabisi jika lot turun >= eatPct% dalam <= eatWin dtk; HAKA menit terakhir: offer berikutnya turun >= 90% dalam <= 10 dtk
        thickMinLot: 10000, thickLotBy: {},       // v9: bid 'ditebali' minimal 10.000 lot; per saham bisa diatur, contoh hakaCfg.thickLotBy.BRPT = 15000
        eatPct: 90, rallyBidWait: 20, rallyHold: 0,           // offer dianggap dimakan habis jika >= 90% terbeli (3 dtk) dan harga pindah; bid harus ditebali <= 20 dtk; indikasi berlaku 300 dtk
        hakiFreqN: 2, hakiFreqPct: 50,            // HAKI 'sering': >= 2 detik berHAKI >= 50% dalam 10 detik (1 = matikan syarat sering)
        domWin: 10, retestConfirmSec: 5, retestMaxWait: 30,     // retest di bawah level breakout: keluar jika penjual dominan >= 5 dtk, atau tanpa pembeli 30 dtk
        dzWin: 30, dzDropPct: 1.0, dzHakiN: 3, dzHoldSec: 8, dzHitN: 2, dzQuietSec: 5,   // demand zone: masif sell turunkan harga >= 1%, level bertahan 8 dtk, dihantam HAKI >= 2x tapi bid diisi, HAKI reda 5 dtk
        autoFlow: true, flowWin: 60, flowSellShare: 0.7, flowBuyShare: 0.6, flowMinTrades: 200, outflowWatchFrac: 0.8, resumeSec: 30, manualOverrideSec: 300,   // auto stop/start trade dari arus pasar
        journalHorizons: [60, 300, 900],                         // detik: harga bayangan dicatat pada 1, 5, dan 15 menit setelah sinyal
        supportWaitSec: 20, supportHold: 900,                    // setelah support jebol: tunggu >= 20 dtk dan ada yang menampung; berlaku 900 detik
        scrValue: 1e8, scrRatio: 0.8,
        slot: 1e7, maxPos: 8, capital: 8e7, feeBuy: 0, feeSell: 0, cooldown: 30, maxAge: 300, sampleMs: 250,
      };
      const KEY_O = 'hakaCfgOverride_v1';          // v11: angka cfg yang diubah lewat hakaSet() tetap berlaku setelah aturan diganti
      let cfgOver = {};
      try { cfgOver = JSON.parse(localStorage.getItem(KEY_O) || '{}') || {}; } catch (e) { cfgOver = {}; }
      for (const k of Object.keys(cfgOver)) if (k in cfg) cfg[k] = cfgOver[k];
      const f = n => Math.round(n).toLocaleString('id-ID');
      const p2 = n => String(n).padStart(2, '0');
      const hms = s => [s / 3600 | 0, s % 3600 / 60 | 0, s % 60].map(p2).join(':');
      const num = s => { const v = parseFloat(String(s).replace(/,/g, '')); return isNaN(v) ? null : v; };
      const tick = p => p < 200 ? 1 : p < 500 ? 2 : p < 2000 ? 5 : p < 5000 ? 10 : 25;
      const today = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
      const midnight = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); })();
      const localSec = () => (Date.now() - midnight) / 1000;
      const MODE = { demand: 'antrean di demand zone (masif sell, bid diisi terus walau di-HAKI, HAKI sudah reda)', last: 'HAKA menit terakhir (offer belum pindah)', direct: 'HAKA langsung (offer sudah pindah, bid tebal)', queue: 'antrean di bid (offer sudah pindah, bid tipis)' };
      const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

      // ---------------------------------------------------------------- orderbook (level 0 = best, dibaca sampai level 9)
      // v11: memori jangka pendek disimpan di window supaya selamat saat aturan diganti (bukan saat refresh halaman)
      let MEM = window.__hakaMem;
      if (!MEM || MEM.day !== today()) MEM = window.__hakaMem = { day: today() };
      const keep = k => MEM[k] || (MEM[k] = new Map());
      const books = keep('books');                // ticker -> [{ms, bid, bl, fb, off, ol, fo, typF}]
      const obTick = new WeakMap();               // panel orderbook terminal -> {code, ms}
      // v12: radar + orderbook dari jendela lain
      const radar = keep('radar');                 // ticker -> R
      const RCFG = { radarMinVal5: 5e8, radarSpikeMin: 2, radarBuyShare: 0.6, radarSupVal: 5e8, radarRallyPct: 2, radarTop: 12 };
      for (const k of Object.keys(RCFG)) if (!(k in cfg)) cfg[k] = cfgOver[k] !== undefined ? cfgOver[k] : RCFG[k];
      if (!('universe' in cfg)) cfg.universe = cfgOver.universe !== undefined ? cfgOver.universe : '';   // '' = semua saham; atau 'BBCA,BBRI,...'
      // orderbook dari jendela lain (haka_reader.js) lewat BroadcastChannel
      const remote = keep('remoteBooks');
      let bc = null;
      try { bc = new BroadcastChannel('haka-ob'); bc.onmessage = e => { const d = e.data; if (d && d.code && d.o) remote.set(d.code, { o: d.o, ms: Date.now(), win: d.win }); }; } catch (e) {}
      function tickerOf(ob) {                     // v11: kode saham panel orderbook terminal (dicari di kepala panel, di-cache 3 dtk)
        const c = obTick.get(ob);
        if (c && Date.now() - c.ms < 3000) return c.code;
        let code = null, e = ob;
        const ok = s => /^[A-Z]{4}(-[A-Z0-9]{1,4})?$/.test(s);
        const w = ob.closest('.react-grid-item');   // Terminal: kode ada di <h2> kepala widget (cadangan: <img alt="BRPT">)
        if (w) {
          for (const h of w.querySelectorAll('h1,h2,h3')) { const v = h.textContent.trim(); if (ok(v)) { code = v; break; } }
          if (!code) for (const im of w.querySelectorAll('img[alt]')) { const v = im.getAttribute('alt').trim(); if (ok(v)) { code = v; break; } }
          if (code) { obTick.set(ob, { code, ms: Date.now() }); return code; }
        }
        for (let i = 0; i < 9 && e && !code; i++, e = e.parentElement) {
          if (e.querySelectorAll('[id^="orderbook-table-tab-"]').length > 1) break;   // sudah keluar dari panel ini
          for (const x of e.querySelectorAll('input')) { const v = (x.value || '').trim().toUpperCase(); if (ok(v)) { code = v; break; } }
          if (code) break;
          for (const x of e.querySelectorAll('span,div,p,a,button,h1,h2,h3,h4')) {
            if (x.children.length || ob.contains(x)) continue;
            const v = x.textContent.trim();
            if (ok(v) && (x.compareDocumentPosition(ob) & Node.DOCUMENT_POSITION_FOLLOWING)) { code = v; break; }
          }
        }
        obTick.set(ob, { code, ms: Date.now() });
        return code;
      }
      function readTermBooks(tmp) {               // v11: baris .price-row = Freq, +/-, Lot, Bid, Offer, Lot, +/-, Freq
        for (const ob of document.querySelectorAll('[id^="orderbook-table-tab-"]')) {
          const code = tickerOf(ob);
          if (!code || tmp.has(code)) continue;
          const o = { lv0: null, freqs: [], bids: [], offs: [] };
          let i = 0;
          for (const row of ob.querySelectorAll('.price-row')) {
            if (i > 9) break;
            const c = row.children;
            if (c.length < 8) continue;
            const v = k => num(c[k].textContent.trim());
            const fb = v(0), bq = v(2), bp = v(3), op = v(4), oq = v(5), fo = v(7);
            if (fb > 0) o.freqs.push(fb);
            if (fo > 0) o.freqs.push(fo);
            if (bp > 0 && bq > 0) o.bids.push({ px: bp, lot: bq });
            if (op > 0 && oq > 0) o.offs.push({ px: op, lot: oq });
            if (i === 0) o.lv0 = { bid: bp, bl: bq, fb, off: op, ol: oq, fo };
            i++;
          }
          tmp.set(code, o);
        }
      }
      function readBooks() {
        const now = Date.now(), tmp = new Map();
        readTermBooks(tmp);
        for (const [code, x] of remote) if (!tmp.has(code) && now - x.ms < 1500) tmp.set(code, x.o);   // v12: dari jendela pembaca lain
        for (const row of document.querySelectorAll('.orderbook-price-row')) {
          const m = /^(.+)-(\d+)-(\d+)$/.exec(row.id || '');
          if (!m || +m[3] > 9) continue;
          const rr = row.querySelector('[id$="-row"]'), oo = row.querySelector('[id$="-offer"]');
          if (!rr || !oo) continue;
          const g = (r, c) => { const e = r.querySelector('.' + c); return e ? num(e.textContent) : null; };
          const o = tmp.get(m[1]) || { lv0: null, freqs: [], bids: [], offs: [] };
          const fb = g(rr, 'bidFreq'), fo = g(oo, 'offFreq');
          if (fb > 0) o.freqs.push(fb);
          if (fo > 0) o.freqs.push(fo);
          const bp = g(rr, 'bid'), bq = g(rr, 'bidLot'), op = g(oo, 'offer'), oq = g(oo, 'offerLot');
          if (bp > 0 && bq > 0) o.bids.push({ px: bp, lot: bq });
          if (op > 0 && oq > 0) o.offs.push({ px: op, lot: oq });
          if (+m[3] === 0) o.lv0 = { bid: g(rr, 'bid'), bl: g(rr, 'bidLot'), fb, off: g(oo, 'offer'), ol: g(oo, 'offerLot'), fo };
          tmp.set(m[1], o);
        }
        for (const [code, o] of tmp) {
          const s = o.lv0;
          if (!s || s.bid === null || s.bl === null || s.off === null || s.ol === null || s.bl <= 0 || s.ol <= 0) continue;
          const sn = { ms: now, bid: s.bid, bl: s.bl, fb: s.fb || 0, off: s.off, ol: s.ol, fo: s.fo || 0, typF: median(o.freqs) };
          const lv = levelsOf(o, sn); sn.res = lv.res; sn.sup = lv.sup;
          sn.om = new Map(o.offs.map(x => [x.px, x.lot])); sn.bm = new Map(o.bids.map(x => [x.px, x.lot]));
          sn.omMax = o.offs.length ? Math.max(...o.offs.map(x => x.px)) : sn.off; sn.bmMin = o.bids.length ? Math.min(...o.bids.map(x => x.px)) : sn.bid;
          const arr = books.get(code) || [];
          arr.push(sn);
          trackLevels(code, sn);
          while (arr.length && now - arr[0].ms > 70000) arr.shift();
          books.set(code, arr);
          if (!stopped && inWindowNow()) detect(code, sn);
        }
        checkStops();
      }
      function levelsOf(o, s) {                  // resistance = offer terdekat >= 5x median lot; support = bid terdekat >= 2x median lot
        let res = null, sup = null;
        if (o.bids.length < 5 || o.offs.length < 5) return { res, sup };
        const mb = median(o.bids.map(x => x.lot)), mo = median(o.offs.map(x => x.lot));
        for (const x of [...o.offs].sort((a, b) => a.px - b.px)) if (x.px >= s.off && mo > 0 && x.lot >= cfg.majorLevel * mo && x.lot * x.px * 100 >= cfg.levelMinValue) { res = { px: x.px, lot: x.lot, x: x.lot / mo }; break; }
        for (const x of [...o.bids].sort((a, b) => b.px - a.px)) if (x.px <= s.bid && mb > 0 && x.lot >= cfg.minorLevel * mb && x.lot * x.px * 100 >= cfg.levelMinValue) { sup = { px: x.px, lot: x.lot, x: x.lot / mb, major: x.lot >= cfg.majorLevel * mb }; break; }
        return { res, sup };
      }
      const latest = t => { const a = books.get(t); return a && a.length ? a[a.length - 1] : null; };
      const watched = t => { const l = latest(t); return !!l && Date.now() - l.ms < 5000; };
      function snapAt(t, ms) {
        const a = books.get(t) || [];
        for (let i = a.length - 1; i >= 0; i--) if (a[i].ms <= ms) return a[i];
        return null;
      }
      // selisih jam: lag = jam komputer (WIB) - jam transaksi di tabel. Penjajaran orderbook memakai lag terendah 10 menit terakhir,
      // jadi kalau running trade tiba-tiba tertinggal, orderbook tetap dicocokkan ke detik yang benar.
      const skews = MEM.skews || (MEM.skews = []), lagHist = MEM.lagHist || (MEM.lagHist = []);
      let lagB = MEM.lagB !== undefined ? MEM.lagB : null;
      const lagNow = () => -median(skews);
      function sampleLag() {
        if (skews.length < 20) return;
        const now = Date.now();
        lagHist.push({ ms: now, lag: lagNow() });
        while (lagHist.length && now - lagHist[0].ms > 600000) lagHist.shift();
        lagB = Math.min(...lagHist.map(x => x.lag));
      }
      const startMs = sec => midnight + (sec + (lagB !== null ? lagB : lagNow())) * 1000;
      const lagBlocked = () => skews.length >= 20 && lagNow() > cfg.maxLagSec;

      // frekuensi (jumlah order) di best level dibanding median frekuensi seluruh level: indikasi ritel vs whale
      const thickB = s => s.bl >= cfg.thickRatio * s.ol && s.bl * s.bid * 100 >= cfg.thickMinValue;
      const thickO = s => s.ol >= cfg.thickRatio * s.bl && s.ol * s.off * 100 >= cfg.thickMinValue;
      const hasF = s => s.typF > 0 && s.fb > 0 && s.fo > 0;
      const fHigh = (x, s) => x >= cfg.freqHigh * s.typF, fLow = (x, s) => x <= cfg.freqLow * s.typF;
      function gatePre(s) {                       // offer belum pindah
        if (!hasF(s)) return null;
        if (thickB(s) && fHigh(s.fb, s) && fLow(s.fo, s)) return `bid tebal tapi frekuensi besar (${f(s.fb)} order, banyak order kecil/ritel) dan offer tipis dengan frekuensi kecil (${f(s.fo)} order)`;
        if (cfg.avoidWhaleOffer && thickO(s) && fLow(s.fo, s)) return `offer tebal dengan frekuensi kecil (${f(s.ol)} lot dalam ${f(s.fo)} order: indikasi whale ingin jualan)`;
        return null;
      }
      function gatePost(s) {                      // offer sudah dimakan dan bid ditebali
        if (!hasF(s)) return null;
        if (thickB(s) && fHigh(s.fb, s)) return `bid tebal tapi frekuensi besar (${f(s.fb)} order), bukan indikasi whale`;
        return null;
      }

      // ---------------------------------------------------------------- state + penyimpanan
      const pos = new Map(), pend = new Map(), cd = new Map();   // dipulihkan dari localStorage
      const open = keep('open'), hw = keep('hw'), lvl = keep('lvl'), brk = keep('brk'), sbreak = keep('sbreak'), evt = keep('evt'), eaten = keep('eaten'), rally = keep('rally'),
            mkt = keep('mkt'), dzLast = keep('dzLast'), last = keep('last'), lastScr = keep('lastScr'), lastPct = keep('lastPct'), tradeSecs = keep('tradeSecs');
      const SC = MEM.sc || {};
      let water = SC.water || 0, closedSec = SC.closedSec !== undefined ? SC.closedSec : -1, logs = [], scrLogs = [], hist = [], tradingOn = true, saveErr = '', dirty = false,
          sound = false, ctx = null, lastSecSeen = SC.lastSecSeen || 0, restored = '', cutConfirm = { t: '', until: 0 }, autoStop = false, manualUntil = 0, buyOkSince = null, flowNow = null;
      const S = { stale: 0, reattach: 0, rows: 0, old: 0, bad: 0, lastRow: '-', lastAt: Date.now(), agree: 0, tot: 0, nSig: 0, noSnap: 0, stops: 0 };
      const KEY_H = 'hakaLiveHist_v1', KEY_S = 'hakaLiveState_v1', KEY_J = 'hakaJournal_v1';
      let jr = [], jrOpen = [], jrSeq = 0, jrDirty = false, jrTickMs = 0;
      const jrLast = new Map();

      function saveHist() { try { localStorage.setItem(KEY_H, JSON.stringify(hist.slice(-3000))); saveErr = ''; } catch (e) { saveErr = String(e); } }
      function saveState() {
        try {
          localStorage.setItem(KEY_S, JSON.stringify({ v: 1, day: today(), saved: Date.now(), on: tradingOn, auto: autoStop,
            pos: [...pos], pend: [...pend], cd: [...cd], logs: logs.slice(0, 120), scr: scrLogs.slice(0, 60) }));
          saveErr = ''; dirty = false;
        } catch (e) { saveErr = String(e); }
      }
      (function restore() {
        try {
          const h = JSON.parse(localStorage.getItem(KEY_H) || 'null'); if (Array.isArray(h)) hist = h;
          const s = JSON.parse(localStorage.getItem(KEY_S) || 'null');
          if (s && s.v === 1) {
            tradingOn = s.on !== false; logs = s.logs || []; scrLogs = s.scr || [];
            autoStop = !!s.auto; if (autoStop && s.day !== today()) { autoStop = false; tradingOn = true; }
            for (const [k, v] of s.pos || []) pos.set(k, v);
            if (s.day === today()) {
              for (const [k, v] of s.cd || []) cd.set(k, v);
              if (Date.now() - s.saved < 120000) for (const [k, v] of s.pend || []) pend.set(k, v);
            }
            restored = `${hist.length} transaksi selesai, ${pos.size} posisi terbuka dipulihkan` + (s.day !== today() ? ` (posisi dari ${s.day})` : '');
          } else if (hist.length) restored = `${hist.length} transaksi selesai dipulihkan`;
        } catch (e) { saveErr = String(e); }
      })();

      function saveJournal() { try { localStorage.setItem(KEY_J, JSON.stringify(jr.slice(-4000))); jrDirty = false; } catch (e) { saveErr = String(e); } }
      (function restoreJournal() {
        try {
          const j = JSON.parse(localStorage.getItem(KEY_J) || 'null');
          if (!Array.isArray(j)) return;
          jr = j; jrSeq = j.reduce((m, r) => Math.max(m, r.id || 0), 0);
          const maxH = cfg.journalHorizons[cfg.journalHorizons.length - 1] * 1000;
          for (const r of jr) { if (!r.done) { if (Date.now() - r.ms0 > maxH) { r.done = true; r.incomplete = true; } else jrOpen.push(r); } jrLast.set(r.t, r); }
        } catch (e) {}
      })();
      function say(cls, txt, t) { logs.unshift({ cls, txt: hms(t || water) + '  ' + txt }); if (logs.length > 120) logs.length = 120; dirty = true; }
      function sayScr(txt, t) { scrLogs.unshift(hms(t || water) + '  ' + txt); if (scrLogs.length > 60) scrLogs.length = 60; dirty = true; }
      function beep(hz) {
        if (!sound || !ctx) return;
        try { const o = ctx.createOscillator(), g = ctx.createGain(); o.connect(g); g.connect(ctx.destination);
              o.frequency.value = hz; g.gain.value = 0.08; o.start(); o.stop(ctx.currentTime + 0.18); } catch (e) {}
      }

      // ---------------------------------------------------------------- engine
      function flow(t, sEnd) {                    // tambahan bersih di best offer / best bid selama jendela
        const out = { offRefill: false, bidBuild: false, offAdd: 0, bidAdd: 0 };
        const e = snapAt(t, startMs(sEnd + 1)), s0 = snapAt(t, startMs(sEnd - cfg.win + 1));
        if (!e || !s0) return out;
        let bl = 0, sl = 0;
        const m = tradeSecs.get(t);
        if (m) for (let k = sEnd - cfg.win + 1; k <= sEnd; k++) { const x = m.get(k); if (x) { bl += x.b; sl += x.s; } }
        if (e.off === s0.off) {
          out.offAdd = e.ol - s0.ol + bl;
          out.offRefill = out.offAdd / s0.ol >= cfg.refillPct && out.offAdd * e.off * 100 >= cfg.obMinValue;
        }
        if (e.bid === s0.bid) {
          out.bidAdd = e.bl - s0.bl + sl;
          out.bidBuild = out.bidAdd / s0.bl >= cfg.bidBuildPct && out.bidAdd * e.bid * 100 >= cfg.obMinValue;
        }
        return out;
      }
      function openPos(t, price, lots, why, mode, sec, via) {
        const cost = lots * price * 100 * (1 + cfg.feeBuy);
        pos.set(t, { entry: price, lots, cost, t: sec, why, mode, day: today(), ver: VER, t0ms: Date.now(), hiBid: price, loBid: price });
        S.nSig++;
        say('buy', `${via} ${t} ${f(lots)} lot @${f(price)} = Rp${f(cost)} | ${MODE[mode]} | alasan: ${why} | stop ${f(price * (1 - cfg.stopPct / 100))}`, sec);
        beep(880); saveState();
      }
      function enter(t, price, why, mode, sec) {
        const lots = Math.floor(cfg.slot / (price * 100));
        if (lots < 1) { say('info', `${t} ${why} ditolak: harga terlalu tinggi untuk slot`, sec); return; }
        openPos(t, price, lots, why, mode, sec, 'BELI');
      }
      function exitPos(t, px, tag, type, sec) {
        const p = pos.get(t);
        const pnl = p.lots * px * 100 * (1 - cfg.feeSell) - p.cost, s = sec || water;
        hist.push({ t, day: p.day, tIn: p.t, tOut: s, entry: p.entry, exit: px, lots: p.lots, pnl, ret: pnl / p.cost * 100,
                    why: p.why, mode: p.mode, exitTag: tag, exitType: type, ver: p.ver, ...trail(p, px) });
        pos.delete(t); hw.delete(t); cd.set(t, s + cfg.cooldown);
        say('sell', `${tag} ${t} ${f(p.lots)} lot @${f(px)} hasil Rp${f(pnl)} (${(pnl / p.cost * 100).toFixed(2)}%) | masuk karena: ${p.why}`, s);
        beep(440); saveHist(); saveState();
      }
      const inWindowNow = () => { const c = localSec(); return c >= cfg.tradeFrom && c <= cfg.tradeUntil; };
      function markPx(t, p) {                     // di luar jam bursa: harga transaksi terakhir (penutupan), bukan bid/offer indikatif
        const l = latest(t);
        if (inWindowNow() && l && Date.now() - l.ms < 5000) { p.mark = l.bid; return l.bid; }
        const lp = last.get(t);
        if (lp) { p.mark = lp; return lp; }
        return p.mark || p.entry;
      }
      const activeBrk = t => { const b = brk.get(t); if (b && Date.now() - b.ms > cfg.breakoutHold * 1000) { brk.delete(t); if (pos.has(t)) say('info', `${t} masa breakout (${cfg.breakoutHold} dtk) selesai, kembali ke aturan HAKI`, water); return null; } return b || null; };
      const activeSB = t => { const b = sbreak.get(t); if (b && Date.now() - b.ms > cfg.supportHold * 1000) { sbreak.delete(t); return null; } return b || null; };
      function trackLevels(t, sn) {                // level besar yang ditembus harga: tidak dibedakan dimakan atau dicabut, cukup harga menembusnya
        const m = lvl.get(t) || {};
        if (m.res && sn.ms - m.res.ms < 30000 && sn.bid >= m.res.px) {
          brk.set(t, { level: m.res.px, lot: m.res.lot, x: m.res.x, ms: sn.ms });
          if (pos.has(t)) { hw.delete(t); say('info', `${t} BREAKOUT resistance ${f(m.res.px)} (${f(m.res.lot)} lot, ${m.res.x.toFixed(1)}x median) tertembus: HOLD. Aturan HAKI biasa tetap berlaku; retest dinilai dari dominasi pembeli vs penjual`, water); }
          m.res = null;
        }
        if (m.sup && sn.ms - m.sup.ms < 30000 && sn.bid < m.sup.px) {
          sbreak.set(t, { level: m.sup.px, lot: m.sup.lot, ms: sn.ms });
          if (pos.has(t) || pend.has(t)) say('info', `${t} support ${f(m.sup.px)} (${f(m.sup.lot)} lot) JEBOL`, water);
          m.sup = null;
        }
        if (sn.res) m.res = Object.assign({ ms: sn.ms }, sn.res);
        if (sn.sup) m.sup = Object.assign({ ms: sn.ms }, sn.sup);
        lvl.set(t, m);
      }
      // ---------------------------------------------------------------- jurnal sinyal + pelacakan bayangan (hanya mengamati)
      const trail = (p, px) => {                  // MFE/MAE posisi: kenaikan tertinggi dan penurunan terdalam selama dipegang (bid), dalam % dari harga masuk
        const hi = Math.max(p.hiBid || px, px), lo = Math.min(p.loBid || px, px);
        return { mfe: +((hi / p.entry - 1) * 100).toFixed(2), mae: +((lo / p.entry - 1) * 100).toFixed(2), heldSec: p.t0ms ? Math.round((Date.now() - p.t0ms) / 1000) : null };
      };
      function journal(kind, decision, c) {
        const { b, sn, cur } = c, now = Date.now(), ref = (kind === 'ENTRY' || kind === 'INDIKASI') ? cur.off : cur.bid, prevR = jrLast.get(b.t), id = ++jrSeq;
        const bb = brk.get(b.t), sbk = sbreak.get(b.t);
        const r = {
          id, ver: VER, day: today(), s: b.s, ms0: now, t: b.t, kind, decision, mode: c.mode || null, why: c.why || '',
          hk: +c.hk.toFixed(1), hi: +c.hi.toFixed(1), buyLots: b.buyLots, sellLots: b.sellLots, buyVal: Math.round(b.buy), sellVal: Math.round(b.sell),
          ol: sn.ol, bl: sn.bl, fb: cur.fb, fo: cur.fo, typF: cur.typF, bid: cur.bid, off: cur.off,
          spreadPct: +((cur.off - cur.bid) / cur.bid * 100).toFixed(3), tickPct: +(tick(cur.off) / cur.off * 100).toFixed(3),
          moved: !!c.moved, offRefill: !!(c.fl && c.fl.offRefill), bidBuild: !!(c.fl && c.fl.bidBuild), thickB: thickB(cur), thickO: thickO(cur),
          resPx: cur.res ? cur.res.px : null, resX: cur.res ? +cur.res.x.toFixed(1) : null, resDistPct: cur.res ? +((cur.res.px / cur.off - 1) * 100).toFixed(2) : null,
          supPx: cur.sup ? cur.sup.px : null, supX: cur.sup ? +cur.sup.x.toFixed(1) : null, supDistPct: cur.sup ? +((cur.sup.px / cur.bid - 1) * 100).toFixed(2) : null,
          brk: !!(bb && now - bb.ms <= cfg.breakoutHold * 1000), sbreak: !!(sbk && now - sbk.ms <= cfg.supportHold * 1000),
          slots: pos.size + pend.size, lag: skews.length >= 20 ? +lagNow().toFixed(1) : null, trading: tradingOn,
          held: pos.has(b.t), retPos: c.retPos != null ? +c.retPos.toFixed(2) : null,
          cluster: prevR && now - prevR.ms0 < 60000 ? prevR.cluster : id,
          ref, mx: null, mn: null, done: false,
        };
        for (const k of [1, 2, 3]) { r['up' + k] = null; r['dn' + k] = null; }
        jr.push(r); jrOpen.push(r); jrLast.set(b.t, r); jrDirty = true;
        if (jr.length > 5000) jr.splice(0, jr.length - 4000);
        return r;
      }
      function shadowPx(t) { const l = latest(t); return inWindowNow() && l && Date.now() - l.ms < 5000 ? l.bid : (last.get(t) || null); }
      function shadowTick() {                     // lacak harga setelah tiap sinyal: ret = % dari harga acuan (ENTRY: offer, HAKI: bid), memakai bid sebagai harga keluar
        const now = Date.now();
        if (now - jrTickMs < 500 || !jrOpen.length) return;
        jrTickMs = now;
        const H = cfg.journalHorizons, win = inWindowNow();
        let changed = false;
        for (const r of jrOpen) {
          if (r.done) continue;
          const age = (now - r.ms0) / 1000;
          if (!win) { r.done = true; r.incomplete = true; changed = true; continue; }
          const px = shadowPx(r.t);
          if (!px) continue;
          const rel = (px / r.ref - 1) * 100;
          if (r.mx === null || rel > r.mx) r.mx = +rel.toFixed(3);
          if (r.mn === null || rel < r.mn) r.mn = +rel.toFixed(3);
          for (const k of [1, 2, 3]) {
            if (r['up' + k] === null && rel >= k) { r['up' + k] = Math.round(age); changed = true; }
            if (r['dn' + k] === null && rel <= -k) { r['dn' + k] = Math.round(age); changed = true; }
          }
          for (const h of H) if (age >= h && r['r' + h] === undefined) { r['r' + h] = +rel.toFixed(3); changed = true; }
          if (age >= H[H.length - 1]) { r.done = true; changed = true; }
        }
        if (changed) { jrOpen = jrOpen.filter(r => !r.done); jrDirty = true; }
      }
      function cutPos(t, tag, type, sec) {
        const p = pos.get(t); if (!p) return false;
        const px = markPx(t, p);
        exitPos(t, px, tag, type, sec || water);
        return true;
      }
      function jctxFor(t, l, extra) { const x = extra || {}; return Object.assign({ b: { t, s: water, buy: 0, sell: 0, buyLots: x.buyLots || 0, sellLots: x.sellLots || 0 }, sn: l, cur: l, hk: 0, hi: 0, fl: null, moved: false }, x); }
      function queueDemand(t, l, why) {           // antri di bid pada demand zone
        const price = l.bid, lots = Math.floor(cfg.slot / (price * 100));
        if (lots < 1) return false;
        pend.set(t, { price, lots, qAhead: l.bl, sold: 0, born: water, why, kind: 'demand', offAt: l.off, olAt: l.ol });
        S.nSig++;
        say('que', `ANTRI ${t} ${f(lots)} lot @${f(price)} (antrean di depan ${f(l.bl)} lot) | ${MODE.demand} | alasan: ${why}`, water);
        saveState(); return true;
      }
      function fillQueue(t, q) { pend.delete(t); openPos(t, q.price, q.lots, q.why, q.kind === 'demand' ? 'demand' : 'queue', water, 'TERISI'); }
      const recent = (t, secs) => { const lim = Date.now() - secs * 1000; return (evt.get(t) || []).filter(e => e.ms > lim); };
      function dominance(t, cur) {                // siapa yang dominan: pembeli (offer dihabisi dan/atau bid diisi terus) atau penjual (bid dihabisi)
        const E = recent(t, cfg.domWin), fl = flow(t, water - 1);
        const nHaka = E.filter(e => e.kind === 'A').length, nHaki = E.filter(e => e.kind === 'I').length;
        const offThick = thickO(cur) || fl.offRefill;
        const buyer = nHaka >= 1 || fl.bidBuild;
        const seller = !fl.bidBuild && (nHaki >= cfg.hakiFreqN || (offThick && nHaki >= 1));
        let who = 'neutral';
        if (buyer && !seller) who = 'buyer'; else if (seller && !buyer) who = 'seller'; else if (buyer && seller) who = nHaka >= nHaki ? 'buyer' : 'seller';
        return { who, nHaka, nHaki, bidFill: fl.bidBuild, offThick };
      }
      const activeRally = t => { const r = rally.get(t); if (r && cfg.rallyHold > 0 && Date.now() - r.ms > cfg.rallyHold * 1000) { rally.delete(t); return null; } return r || null; };
      function checkRally(t) {                    // offer dihabisi -> harga itu jadi bid dan ditebali >= thickLot (bukan ritel) => INDIKASI RALLY
        const e = eaten.get(t); if (!e) return;
        const l = latest(t), now = Date.now();
        if (!l) return;
        if (now - e.ms > cfg.rallyBidWait * 1000) {
          eaten.delete(t);
          journal('INDIKASI', 'TANPA_PENEBALAN', jctxFor(t, l, { why: `offer ${f(e.oldOff)} dihabisi, tapi bid tidak ditebali >= ${f(thickLot(t))} lot dalam ${cfg.rallyBidWait} dtk`, moved: true }));
          return;
        }
        const lot = lotB(l, e.oldOff);
        if (!(lot >= thickLot(t))) return;
        if (l.bid === e.oldOff && hasF(l) && fHigh(l.fb, l)) return;   // ditebali banyak order kecil (ritel): belum dihitung
        eaten.delete(t); rally.set(t, { level: e.oldOff, ms: now, lot });
        const why = `offer ${f(e.oldOff)} (${f(e.lot)} lot) dihabisi, kini jadi bid dengan ${f(lot)} lot (min ${f(thickLot(t))})`;
        journal('INDIKASI', 'RALLY_TERBENTUK', jctxFor(t, l, { why, moved: true }));
        say('info', `${t} INDIKASI RALLY: ${why}. Tunggu HAKA menit terakhir di offer ${f(l.off)}`, water);
      }
      let dzMs = 0;
      function checkDemandZones() {               // antri bid hanya di level yang terbukti punya demand setelah masif sell
        const now = Date.now();
        if (now - dzMs < 1000) return; dzMs = now;
        if (!tradingOn || lagBlocked() || !inWindowNow()) return;
        for (const t of [...books.keys()]) {
          if (!watched(t) || pos.has(t) || pend.has(t) || (cd.get(t) || 0) > water || now - (dzLast.get(t) || 0) < 120000) continue;
          if (pos.size + pend.size >= cfg.maxPos) break;
          const l = latest(t), arr = books.get(t), hakiE = recent(t, cfg.dzWin).filter(e => e.kind === 'I');
          if (hakiE.length < cfg.dzHakiN) continue;                                   // masif sell: bid dihabisi berulang
          let hiBid = 0; for (const x of arr) if (x.ms >= now - cfg.dzWin * 1000 && x.bid > hiBid) hiBid = x.bid;
          const drop = (hiBid / l.bid - 1) * 100;
          if (drop < cfg.dzDropPct) continue;                                         // yang menyebabkan harga turun
          let since = now; for (let i = arr.length - 1; i >= 0 && arr[i].bid === l.bid; i--) since = arr[i].ms;
          const heldS = (now - since) / 1000;
          if (heldS < cfg.dzHoldSec) continue;                                        // harga bertahan di level ini
          const hits = hakiE.filter(e => e.px === l.bid && e.bidNow === l.bid);
          if (hits.length < cfg.dzHitN) continue;                                     // level ini disiram berkali-kali tapi tidak jebol...
          const fl = flow(t, water - 1), peakHit = Math.max(...hits.map(e => e.L0));
          if (!(fl.bidBuild || l.bl >= 0.5 * peakHit)) continue;                      // ...dan bid diisi lagi
          const quiet = (now - Math.max(...hakiE.map(e => e.ms))) / 1000;
          if (quiet < cfg.dzQuietSec) continue;                                       // HAKI sudah selesai
          if (hasF(l) && fHigh(l.fb, l)) continue;                                    // bukan order ritel
          dzLast.set(t, now);
          const why = `demand zone ${f(l.bid)}: bid dihabisi ${hakiE.length}x dalam ${cfg.dzWin} dtk, harga turun ${drop.toFixed(1)}% dari ${f(hiBid)}, level bertahan ${heldS.toFixed(0)} dtk, disiram ${hits.length}x tapi bid diisi lagi, HAKI reda ${quiet.toFixed(0)} dtk`;
          journal('ENTRY', 'ANTRI_DEMAND', jctxFor(t, l, { why, mode: 'demand' }));
          queueDemand(t, l, why);
        }
      }
      function flowStats() {                      // arus beli/jual seluruh pasar + konfirmasi watchlist
        let b = 0, s2 = 0, n = 0;
        for (let k = water - cfg.flowWin + 1; k <= water; k++) { const x = mkt.get(k); if (x) { b += x.b; s2 += x.s; n += x.n; } }
        let tw = 0, ow = 0;
        for (const t of books.keys()) {
          if (!watched(t)) continue;
          const m = tradeSecs.get(t); if (!m) continue;
          let bl = 0, sl = 0;
          for (let k = water - cfg.flowWin + 1; k <= water; k++) { const x = m.get(k); if (x) { bl += x.b; sl += x.s; } }
          if (bl + sl === 0) continue;
          tw++; if (sl > bl) ow++;
        }
        return { n, buyShare: b + s2 ? b / (b + s2) : 0.5, sellShare: b + s2 ? s2 / (b + s2) : 0.5, tw, ow, wFrac: tw ? ow / tw : 0 };
      }
      function setTrading(on, auto, reason) {
        tradingOn = !!on; autoStop = !!auto && !on;
        if (!auto) { manualUntil = tradingOn ? Date.now() + cfg.manualOverrideSec * 1000 : 0; buyOkSince = null; }
        say('info', (auto ? 'AUTO ' : '') + (tradingOn ? 'START TRADE: entry baru diizinkan lagi' : 'STOP TRADE: tidak ada entry baru' + (cfg.manageWhenStopped ? ', posisi terbuka tetap dijaga' : '')) + (reason ? ` | ${reason}` : ''), water);
        saveState(); render(); return tradingOn;
      }
      let flowMs = 0;
      function checkFlow() {
        const now = Date.now();
        if (now - flowMs < 1000) return; flowMs = now;
        flowNow = flowStats();
        const fs = flowNow;
        if (!cfg.autoFlow || !inWindowNow() || fs.n < cfg.flowMinTrades) return;
        const outflow = fs.sellShare >= cfg.flowSellShare && fs.tw > 0 && fs.wFrac >= cfg.outflowWatchFrac;
        if (tradingOn && outflow && now >= manualUntil) {
          setTrading(false, true, `outflow: pasar jual ${f(fs.sellShare * 100)}% dari ${f(fs.n)} transaksi, ${fs.ow}/${fs.tw} watchlist net jual`);
        } else if (!tradingOn && autoStop) {
          if (fs.buyShare >= cfg.flowBuyShare) {
            if (!buyOkSince) buyOkSince = now;
            if (now - buyOkSince >= cfg.resumeSec * 1000) { buyOkSince = null; setTrading(true, true, `pembeli kembali: beli ${f(fs.buyShare * 100)}% dari ${f(fs.n)} transaksi`); }
          } else buyOkSince = null;
        }
      }
      // ---------------------------------------------------------------- v9: HAKA/HAKI = perubahan lot di orderbook
      function lotO(sn, px) { if (!sn) return null; if (px < sn.off || px <= sn.bid) return 0; if (sn.om) { if (px > sn.omMax) return null; return sn.om.get(px) || 0; } return px === sn.off ? sn.ol : null; }
      function lotB(sn, px) { if (!sn) return null; if (px > sn.bid || px >= sn.off) return 0; if (sn.bm) { if (px < sn.bmMin) return null; return sn.bm.get(px) || 0; } return px === sn.bid ? sn.bl : null; }
      function peakLot(t, side, px, fromMs) {
        const a = books.get(t) || []; let mx = 0;
        for (let i = a.length - 1; i >= 0 && a[i].ms >= fromMs; i--) { const v = side === 'o' ? lotO(a[i], px) : lotB(a[i], px); if (v > mx) mx = v; }
        return mx;
      }
      const thickLot = t => (cfg.thickLotBy && cfg.thickLotBy[t]) || cfg.thickMinLot;
      const lastFire = keep('lastFire'), lmTried = keep('lmTried');
      function depletedLevels(t, side, now, winSec, pct) {   // level yang lot-nya turun >= pct% dari puncaknya dalam winSec dtk (dimakan atau dicabut)
        const a = books.get(t) || [], from = now.ms - winSec * 1000, prices = new Set();
        let n = 0;
        for (let i = a.length - 1; i >= 0 && a[i].ms >= from; i--) { n++; const m = side === 'o' ? a[i].om : a[i].bm; if (m) for (const px of m.keys()) prices.add(px); }
        if (n < 2) return [];
        const out = [];
        for (const px of prices) {
          if (side === 'o' ? px > now.off : px < now.bid) continue;   // hanya level yang sekarang terbaik atau sudah tertembus
          const L0 = peakLot(t, side, px, from), Ln = side === 'o' ? lotO(now, px) : lotB(now, px);
          if (Ln === null || !(L0 > 0)) continue;
          const Lpk = Math.max(L0, peakLot(t, side, px, now.ms - cfg.eatLookback * 1000));   // sebagian besar lot level itu harus hilang DI DALAM jendela
          const dp = (L0 - Ln) / Lpk * 100;
          if (dp >= pct && Lpk * px * 100 >= cfg.obMinValue) out.push({ px, L0: Lpk, Ln, dp });
        }
        return out.sort((x, y) => side === 'o' ? x.px - y.px : y.px - x.px);
      }
      const trimEvt = E => { const lim = Date.now() - 120000; while (E.length && E[0].ms < lim) E.shift(); };
      function detect(t, now) {
        const fresh = (side, L) => L.filter(d => {   // satu kejadian per level; level yang sama baru dihitung lagi kalau lot-nya dibangun ulang >= 50%
          const k = t + '|' + side + '|' + d.px, lf = lastFire.get(k);
          if (lf && now.ms - lf.ms < 60000 && peakLot(t, side, d.px, lf.ms + 1) < 0.5 * lf.pk) return false;
          lastFire.set(k, { ms: now.ms, pk: d.L0 }); return true;
        });
        const A = fresh('o', depletedLevels(t, 'o', now, cfg.eatWin, cfg.eatPct));
        if (A.length) onOfferEaten(t, A, now);
        const B = fresh('b', depletedLevels(t, 'b', now, cfg.eatWin, cfg.eatPct));
        if (B.length) onBidEaten(t, B, now);
        checkLastMinute(t, now);
      }
      function onOfferEaten(t, L, now) {          // HAKA: offer dihabisi dalam sekejap
        const top = L[L.length - 1], lots = L.reduce((a, d) => a + (d.L0 - d.Ln), 0);
        const E = evt.get(t) || []; E.push({ kind: 'A', ms: now.ms, s: water, px: top.px, dp: top.dp, lots, n: L.length, L0: top.L0 }); trimEvt(E); evt.set(t, E);
        lastPct.set(t, Object.assign(lastPct.get(t) || {}, { aPx: top.px, aLots: lots, aS: water, aN: L.length }));
        if (pos.has(t)) return;
        const r = rally.get(t);
        if (r && top.px > r.level) {
          journal('INDIKASI', 'LAST_MINUTE_TERLEWAT', jctxFor(t, now, { why: `offer ${f(top.px)} langsung habis sebelum HAKA menit terakhir terpicu`, hk: top.dp, buyLots: lots }));
          say('info', `${t} offer ${f(top.px)} langsung habis sebelum HAKA menit terakhir terpicu (terlewat). Rantai indikasi berlanjut dari level ini`, water);
          rally.delete(t);
        }
        eaten.set(t, { oldOff: top.px, lot: top.L0, ms: now.ms, s: water, n: L.length });
        checkRally(t);
      }
      function onBidEaten(t, L, now) {            // HAKI: bid dihabisi dalam sekejap (simetris)
        const top = L[0], lots = L.reduce((a, d) => a + (d.L0 - d.Ln), 0), swept = now.bid < top.px;
        const E = evt.get(t) || []; E.push({ kind: 'I', ms: now.ms, s: water, px: top.px, dp: top.dp, lots, n: L.length, L0: top.L0, bidNow: now.bid }); trimEvt(E); evt.set(t, E);
        lastPct.set(t, Object.assign(lastPct.get(t) || {}, { iPx: top.px, iLots: lots, iS: water, iN: L.length }));
        const p = pos.get(t);
        if (!p || !managing()) return;
        S.nSig++;
        const txt = `HAKI: bid ${f(top.px)} dihabisi ${f(Math.min(top.dp, 100))}% (${f(lots)} lot dalam <= ${cfg.eatWin} dtk${L.length > 1 ? ', ' + L.length + ' level' : ''})${swept ? ', bid turun ke ' + f(now.bid) : ''}`;
        const retPre = (top.px / p.entry - 1) * 100;
        const Jh = d => journal('HAKI', d, jctxFor(t, now, { why: txt, hi: top.dp, retPos: retPre, sellLots: lots }));
        const w = hw.get(t), nSering = recent(t, 10).filter(e => e.kind === 'I').length;
        if (!w && nSering < cfg.hakiFreqN) { say('info', `${t} ${txt}: belum sering (${nSering} dari ${cfg.hakiFreqN} kali dalam 10 dtk)`, water); Jh('HAKI_BELUM_SERING'); return; }
        if (!w) {
          if (retPre < cfg.rallyPct) { say('info', `${t} ${txt} diabaikan: belum rally (${retPre.toFixed(2)}% sebelum siraman, perlu >= ${cfg.rallyPct}%), stop ${cfg.stopPct}% menjaga`, water); Jh('DIABAIKAN_BELUM_RALLY'); return; }
          hw.set(t, { phase: 'watch', ms: Date.now(), px: top.px, L0: top.L0, hi: top.dp, s: water });
          Jh('PANTAU');
          say('info', `${t} ${txt}, sering, rally ${retPre.toFixed(2)}%: pantau ${cfg.hakiWatch} dtk apakah bid diisi lagi (hold) atau tidak (siaga take profit)`, water);
          return;
        }
        if (w.phase === 'watch') { say('info', `${t} ${txt} saat masa pantau: lanjut memantau bid`, water); Jh('LANJUT_PANTAU'); return; }
        const fl = flow(t, water - 1), offOK = fl.offRefill || thickO(now);
        if (offOK && swept) {
          Jh('TAKE_PROFIT');
          const retNow = (now.bid / p.entry - 1) * 100;
          exitPos(t, now.bid, retNow > 0 ? `TAKE PROFIT (bid tidak diisi ${cfg.hakiWatch} dtk, offer ditebali ${f(now.ol)} lot, ${txt})`
                                          : `KELUAR (bid tidak diisi, offer ditebali, ${txt}, posisi sudah di bawah harga masuk)`, 'TP', water);
        } else if (offOK) { say('info', `${t} ${txt} saat siaga, offer sudah tebal tapi bid belum turun ke harga berikutnya: tunggu`, water); Jh('TUNGGU_HARGA_BERIKUTNYA'); }
        else { say('info', `${t} ${txt} saat siaga, tapi offer belum tebal (${f(now.ol)} lot vs bid ${f(now.bl)}): tunggu`, water); Jh('TUNGGU_OFFER_BELUM_TEBAL'); }
      }
      function checkLastMinute(t, now) {          // v10: tanpa batas waktu. Sisa lot offer <= 20% dari puncaknya + pembeli dominan => HAKA
        if (pos.has(t) || pend.has(t)) return;
        const r = activeRally(t);
        if (!r) return;
        const P2 = now.off;
        if (P2 <= r.level) return;
        if (!r.ref || r.ref.px !== P2) r.ref = { px: P2, pk: now.ol, ms: now.ms, b: 0, s: 0, nI: 0, waitLogged: false };   // harga ini baru jadi offer terbaik: mulai catat
        const ref = r.ref;
        if (now.ol > ref.pk) ref.pk = now.ol;
        const Ln = now.ol;
        if (Ln <= 0) return;
        const remain = Ln / ref.pk * 100;
        if (remain > cfg.lmRemainPct || ref.pk * P2 * 100 < cfg.obMinValue) return;
        const tot = ref.b + ref.s, share = tot ? ref.b / tot : 0;
        const nI = recent(t, Math.max(1, (now.ms - ref.ms) / 1000)).filter(e => e.kind === 'I').length;
        const buyerDom = ref.b > 0 && share >= cfg.lmBuyShare && nI === 0;
        const domTxt = `beli ${f(ref.b)} lot vs jual ${f(ref.s)} lot (${f(share * 100)}% beli)` + (nI ? `, bid disiram ${nI}x` : '');
        if (!buyerDom) {
          if (!ref.waitLogged) {
            ref.waitLogged = true;
            journal('ENTRY', 'DITAHAN_BELUM_DOMINAN_BELI', jctxFor(t, now, { why: `offer ${f(P2)} sisa ${f(remain)}% tapi pembeli belum dominan: ${domTxt}`, mode: 'last', hk: 100 - remain }));
            say('info', `${t} offer ${f(P2)} tinggal ${f(remain)}% (${f(Ln)} dari ${f(ref.pk)} lot) tapi pembeli belum dominan (${domTxt}): tunggu`, water);
          }
          return;
        }
        const key = P2 + '|' + r.ms;
        if (lmTried.get(t) === key) return;
        lmTried.set(t, key);
        const why = `HAKA menit terakhir: offer ${f(P2)} tinggal ${f(remain)}% (${f(ref.pk)} -> ${f(Ln)} lot), pembeli dominan: ${domTxt}` + ` | indikasi rally: offer ${f(r.level)} dihabisi, bid ditebali ${f(r.lot)} lot`;
        tryEnterLM(t, now, P2, why, 100 - remain, ref.pk - Ln);
      }
      function tryEnterLM(t, now, P2, why, dp, lots) {
        S.nSig++;
        const Je = d => journal('ENTRY', d, jctxFor(t, now, { why, mode: 'last', hk: dp, buyLots: lots }));
        if (!tradingOn) { say('info', `${t} ${why} | tidak dieksekusi: trading dihentikan${autoStop ? ' (otomatis: outflow pasar)' : ''}`, water); Je('TRADING_STOP'); return; }
        if (lagBlocked()) { say('info', `${t} ${why} | tidak dieksekusi: running trade tertinggal ${lagNow().toFixed(0)} dtk dari jam WIB`, water); Je('LAG_TINGGI'); return; }
        if ((cd.get(t) || 0) > water) { say('info', `${t} ${why} | masa tunggu`, water); Je('MASA_TUNGGU'); return; }
        const sb = activeSB(t);
        if (sb) {
          const fl = flow(t, water - 1), waited = (Date.now() - sb.ms) / 1000, strong = fl.bidBuild && !(hasF(now) && fHigh(now.fb, now));
          if (waited < cfg.supportWaitSec || !strong) { say('info', `${t} ${why} | DITAHAN: support ${f(sb.level)} jebol ${f(waited)} dtk lalu, tunggu ada yang menampung`, water); Je('DITAHAN_SUPPORT_JEBOL'); return; }
          sbreak.delete(t);
        }
        if (pos.size + pend.size >= cfg.maxPos) {
          let victim = null, worst = Infinity;
          for (const [u, q] of pos) { const px = markPx(u, q), r2 = (px / q.entry - 1) * 100; if (r2 < worst) { worst = r2; victim = u; } }
          if (victim && (worst < 0 || !cfg.rotateOnlyIfLoss)) {
            Je('ROTASI');
            cutPos(victim, `CUT ROTASI (diganti ${t}, posisi ${worst.toFixed(2)}%)`, 'ROTASI', water);
            rally.delete(t); enter(t, P2, why + ` [rotasi: menggantikan ${victim}]`, 'last', water);
          } else { say('info', `${t} ${why} | ditolak: slot penuh dan tidak ada posisi rugi untuk diganti`, water); Je('DITOLAK_SLOT_TANPA_RUGI'); }
          return;
        }
        Je('BELI'); rally.delete(t);
        enter(t, P2, why, 'last', water);
      }
      function deplNow(t, side, l) { const px = side === 'o' ? l.off : l.bid, L0 = peakLot(t, side, px, l.ms - cfg.eatWin * 1000), Ln = side === 'o' ? l.ol : l.bl; return L0 > 0 ? Math.max(0, (L0 - Ln) / L0 * 100) : 0; }
      const bidRefilled = (cur, w) => cur.bid > w.px || (cur.bid === w.px && cur.bl >= cfg.bidRefillBack * w.L0);
      const managing = () => tradingOn || cfg.manageWhenStopped;

      function checkStops() {
        shadowTick();
        const win = inWindowNow();
        if (win) {
          for (const t of [...eaten.keys()]) checkRally(t);
          for (const [t, r] of [...rally]) {
            const l = latest(t);
            if (cfg.rallyHold > 0 && Date.now() - r.ms > cfg.rallyHold * 1000) { rally.delete(t); say('info', `${t} indikasi rally kedaluwarsa (${cfg.rallyHold} dtk)`, water); }
            else if (l && l.bid < r.level - cfg.retestTol * tick(r.level)) { rally.delete(t); say('info', `${t} indikasi rally batal: bid turun di bawah ${f(r.level)}`, water); }
          }
          checkDemandZones();
        }
        if (win && managing()) for (const [t, p] of [...pos]) {
          const l = latest(t);
          if (!l || Date.now() - l.ms > 5000) continue;
          p.mark = l.bid;
          if (l.bid > (p.hiBid || 0)) p.hiBid = l.bid;
          if (!p.loBid || l.bid < p.loBid) p.loBid = l.bid;
          if (l.bid <= p.entry * (1 - cfg.stopPct / 100)) { S.stops++; exitPos(t, l.bid, `STOP ${cfg.stopPct}%`, 'STOP', water); continue; }
          const bk = activeBrk(t);
          if (bk && l.bid <= bk.level - cfg.retestTol * tick(bk.level)) {     // retest di bawah level breakout: lihat siapa yang dominan, jangan buru-buru
            const now = Date.now();
            if (!bk.below) bk.below = now;
            const d = dominance(t, l);
            if (d.who === 'seller') { if (!bk.sellSince) bk.sellSince = now; } else bk.sellSince = null;
            const sellFor = bk.sellSince ? (now - bk.sellSince) / 1000 : 0, below = (now - bk.below) / 1000;
            if (sellFor >= cfg.retestConfirmSec || (d.who === 'neutral' && below >= cfg.retestMaxWait)) {
              const retNow = (l.bid / p.entry - 1) * 100, why2 = d.who === 'seller' ? `penjual dominan: HAKI ${d.nHaki}x dalam ${cfg.domWin} dtk, bid tidak diisi` : `tidak ada pembeli ${cfg.retestMaxWait} dtk di bawah level`;
              brk.delete(t);
              exitPos(t, l.bid, retNow > 0 ? `TAKE PROFIT (retest ${f(bk.level)} jebol, ${why2})` : `KELUAR (retest ${f(bk.level)} jebol, ${why2}, posisi di bawah harga masuk)`, 'RETEST', water);
              continue;
            }
          } else if (bk) { bk.below = null; bk.sellSince = null; }
          const w = hw.get(t);
          if (!w) continue;
          if (w.phase === 'watch') {              // pantau bid sampai hakiWatch detik sejak HAKI
            if (Date.now() - w.ms < cfg.hakiWatch * 1000) continue;
            if (bidRefilled(l, w)) { hw.delete(t); say('info', `${t} HOLD: bid diisi lagi setelah HAKI ${f(w.hi)}% (bid ${f(l.bl)} lot @${f(l.bid)}, sebelumnya ${f(w.L0)} lot @${f(w.px)})`, water); }
            else { w.phase = 'armed'; w.armedAt = Date.now(); say('info', `${t} bid TIDAK diisi lagi setelah ${cfg.hakiWatch} dtk (bid ${f(l.bl)} lot @${f(l.bid)}): SIAGA take profit, menunggu offer ditebali + HAKI menyapu ke harga berikutnya`, water); }
          } else if (w.phase === 'armed') {
            const flA = flow(t, water - 1);
            if (l.bid < w.px && (flA.offRefill || thickO(l))) {   // siaga: offer ditebali dan bid sudah disiram ke harga berikutnya
              const retNow = (l.bid / p.entry - 1) * 100;
              exitPos(t, l.bid, retNow > 0 ? `TAKE PROFIT (bid tidak diisi ${cfg.hakiWatch} dtk, offer ditebali ${f(l.ol)} lot, bid ${f(w.px)} habis disiram ke ${f(l.bid)})`
                                           : `KELUAR (bid tidak diisi, offer ditebali, bid ${f(w.px)} habis disiram ke ${f(l.bid)}, posisi di bawah harga masuk)`, 'TP', water);
              continue;
            }
            if (bidRefilled(l, w)) { hw.delete(t); say('info', `${t} siaga dibatalkan: bid kembali terisi (HOLD)`, water); }
            else if (Date.now() - w.armedAt > cfg.armedTimeout * 1000) { hw.delete(t); say('info', `${t} siaga take profit habis waktu (${cfg.armedTimeout} dtk), kembali normal`, water); }
          }
        }
        for (const [t, q] of [...pend]) {
          const l = latest(t); if (!l) continue;
          if (!tradingOn) { pend.delete(t); say('info', `${t} antrean dibatalkan: trading dihentikan`, water); saveState(); }
          else if (!win) { pend.delete(t); say('info', `${t} antrean dibatalkan: di luar jam sinyal`, water); saveState(); }
          else if (l.off > q.offAt) {             // offer dimakan sekaligus saat kita antri: beralih ke aturan indikasi rally
            pend.delete(t); eaten.set(t, { oldOff: q.offAt, lot: q.olAt, ms: Date.now(), s: water });
            say('info', `${t} antrean dibatalkan: offer dimakan sekaligus saat kita antri. Beralih ke aturan: offer pindah jadi bid ditebali, lalu HAKA menit terakhir di offer berikutnya`, water); saveState();
          }
          else if (water - q.born > cfg.queueTimeout) { pend.delete(t); say('info', `${t} antrean dibatalkan: waktu habis, belum terisi`, water); saveState(); }
          else if (l.bid >= q.price + 2 * tick(q.price)) { pend.delete(t); say('info', `${t} antrean dibatalkan: harga sudah lari`, water); saveState(); }
        }
      }

      function evaluate(b) {                      // v9: Running Trade hanya untuk screener, arus pasar, jam, dan pengisian antrean; HAKA/HAKI dari orderbook (detect)
        if (b.s < cfg.tradeFrom || b.s > cfg.tradeUntil) return;
        if (watched(b.t)) return;
        const tot = b.buy + b.sell;
        if (b.buy >= cfg.scrValue && b.buy / tot >= cfg.scrRatio && b.s - (lastScr.get(b.t) || -999) > 60) {
          lastScr.set(b.t, b.s);
          sayScr(`${b.t} agresif beli Rp${f(b.buy / 1e6)}jt (${f(b.buy / tot * 100)}%)`, b.s);
        }
      }
      function closeUpTo(limit) {
        for (const [k, b] of open) if (b.s <= limit) { open.delete(k); evaluate(b); }
        if (limit > closedSec) closedSec = limit;
      }
      function onTrade(r) {
        if (r.board === 'RG') radarAdd(r);
        if (r.board === 'RG' && (r.side === 'B' || r.side === 'S')) { const ri0 = rally.get(r.ticker); if (ri0 && ri0.ref) { if (r.side === 'B') ri0.ref.b += r.lot; else ri0.ref.s += r.lot; } }
        if (r.board !== 'RG') return;
        const prev = last.get(r.ticker); last.set(r.ticker, r.price);
        const sided = r.side === 'B' || r.side === 'S';
        if (sided) {                              // arus beli/jual seluruh pasar (semua saham di Running Trade)
          let mm = mkt.get(r.sec);
          if (!mm) { mm = { b: 0, s: 0, n: 0 }; mkt.set(r.sec, mm); if (mkt.size > 160) for (const k2 of mkt.keys()) if (k2 < r.sec - 130) mkt.delete(k2); }
          const v0 = r.price * r.lot * 100; if (r.side === 'B') mm.b += v0; else mm.s += v0; mm.n++;
        }
        if (sided && prev !== undefined && r.price !== prev) { S.tot++; if ((r.side === 'B') === (r.price > prev)) S.agree++; }
        if (sided && r.sec > closedSec) {
          const k = r.ticker + '|' + r.sec;
          let b = open.get(k);
          if (!b) { b = { t: r.ticker, s: r.sec, buy: 0, sell: 0, buyLots: 0, sellLots: 0, hiBuy: 0, loSell: Infinity }; open.set(k, b); }
          const v = r.price * r.lot * 100;
          if (r.side === 'B') { b.buy += v; b.buyLots += r.lot; if (r.price > b.hiBuy) b.hiBuy = r.price; }
          else { b.sell += v; b.sellLots += r.lot; if (r.price < b.loSell) b.loSell = r.price; }
          let m = tradeSecs.get(r.ticker); if (!m) { m = new Map(); tradeSecs.set(r.ticker, m); }
          let x = m.get(r.sec); if (!x) { x = { b: 0, s: 0 }; m.set(r.sec, x); }
          if (r.side === 'B') x.b += r.lot; else x.s += r.lot;
          if (m.size > 100) for (const k2 of m.keys()) if (k2 < r.sec - 80) m.delete(k2);
        }
        if (r.sec > water) { water = r.sec; closeUpTo(water - 1); }
        if (r.side === 'S') {
          const q = pend.get(r.ticker);
          if (q && r.price === q.price && r.sec > q.born) { q.sold += r.lot; if (q.sold >= q.qAhead + q.lots) fillQueue(r.ticker, q); }
        }
      }

      // ---------------------------------------------------------------- baca running trade
      function parseCells(c) {                    // c = teks sel sesuai urutan header
        if (!c || c.length <= Math.max(...Object.values(I))) return null;
        const p = c[I.time].trim().split(':').map(Number);
        if (p.length !== 3 || p.some(isNaN)) return null;
        const price = num(c[I.price].trim().split(/\s+/)[0]), lot = num(c[I.lot]);
        if (!(price > 0) || !(lot > 0)) return null;
        const a = c[I.action].trim().toLowerCase();
        const pm = /\(([-+]?[\d.,]+)%\)/.exec(c[I.price]);   // "910 (-0.55%)": persen vs penutupan kemarin
        return { sec: p[0] * 3600 + p[1] * 60 + p[2], ticker: c[I.code].trim(), price, lot, pct: pm ? parseFloat(pm[1].replace(/,/g, '')) : null,
                 side: a === 'buy' ? 'B' : a === 'sell' ? 'S' : '', board: c[I.market].trim() || 'RG' };
      }
      function parse(tr) {
        if (Array.isArray(tr)) return parseCells(tr);
        const c = tr.cells;
        return c ? parseCells([...c].map(x => x.innerText)) : null;
      }
      function take(tr, retry, force) {
        const r = parse(tr);
        if (!r) { if (retry) setTimeout(() => take(tr, false), 60); else S.bad++; return; }
        if (Math.abs(r.sec - localSec()) > cfg.maxAge) { S.old++; return; }
        if (!force && r.sec < lastSecSeen - 2) { S.stale++; return; }
        if (r.sec > lastSecSeen) lastSecSeen = r.sec;
        skews.push(r.sec - localSec()); if (skews.length > 101) skews.shift();
        S.rows++; S.lastAt = Date.now(); S.lastRow = hms(r.sec);
        onTrade(r);
      }
      const seen = new WeakSet();
      const obs = new MutationObserver(muts => {
        for (const m of muts) for (const n of m.addedNodes) {
          if (n.nodeType !== 1 || n.tagName !== 'TR' || seen.has(n)) continue;
          seen.add(n); take(n, true);
        }
      });
      let curBody = tbody;
      if (curBody) obs.observe(curBody, { childList: true });
      // v11: Terminal memakai daftar virtual (baris dipakai ulang), jadi dibaca berkala lalu dicocokkan dengan bacaan sebelumnya
      let rt = term, tRT = null;
      const rowsNow = () => {
        const out = [];
        for (const row of rt.box.querySelectorAll('.row')) {
          const c = [...row.children].filter(x => !x.classList.contains('column-gap')).map(x => x.textContent);
          if (c.length > Math.max(...Object.values(I))) out.push(c);
        }
        const tsec = c => { const p = c[I.time].trim().split(':').map(Number); return p[0] * 3600 + p[1] * 60 + p[2]; };
        return out.map((c, i) => [tsec(c), i, c]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(x => x[2]);   // terbaru di atas
      };
      function pollRT() {
        if (!rt) return;
        if (!document.contains(rt.h)) { const n = termRT(); if (!n) return; rt = n; S.reattach++; }
        const cur = rowsNow(), keys = cur.map(c => c.join('|'));
        const prev = MEM.rtPrev;
        MEM.rtPrev = keys.slice(0, 40);
        if (!prev || !prev.length) return;          // bacaan pertama: hanya jadi patokan
        let n = keys.length;
        for (let i = 0; i < keys.length; i++) {      // cari posisi baris teratas sebelumnya di bacaan sekarang
          const k = Math.min(5, prev.length, keys.length - i);
          let ok = k > 0;
          for (let j = 0; j < k && ok; j++) if (keys[i + j] !== prev[j]) ok = false;
          if (ok) { n = i; break; }
        }
        if (n === keys.length && keys.length) S.gap = (S.gap || 0) + 1;
        for (let i = n - 1; i >= 0; i--) take(cur[i], false);
      }
      const loopRT = () => { if (stopped) return; try { pollRT(); } catch (e) { S.bad++; } tRT = setTimeout(loopRT, 200); };
      function watchBody() {
        if (term) return;
        const nb = document.querySelector('#running-trade tbody');
        if (!nb || nb === curBody) return;
        obs.disconnect(); curBody = nb; S.reattach++;
        const cut = lastSecSeen, fresh = [];
        for (const tr of nb.querySelectorAll('tr')) { seen.add(tr); const r = parse(tr); if (r && r.sec > cut) fresh.push([r.sec, tr]); }
        fresh.sort((a, b) => a[0] - b[0]);
        for (const [, tr] of fresh) take(tr, false, true);
        obs.observe(nb, { childList: true });
      }
      const inMarket = () => { if (window.hakaAlwaysOn) return true; const c = localSec(); return c >= 8 * 3600 + 55 * 60 && c <= 15 * 3600 + 55 * 60; };
      let tBook = null, timer = null, stopped = false;
      const loopBook = () => { if (stopped) return; readBooks(); window.__hakaBeatB = Date.now(); tBook = setTimeout(loopBook, inMarket() ? cfg.sampleMs : 5000); };
      loopBook();
      if (term) loopRT();

      // ---------------------------------------------------------------- panel
      const el = (tag, st, txt) => { const e = document.createElement(tag); Object.assign(e.style, st || {}); if (txt != null) e.textContent = txt; return e; };
      const C = { up: '#3ddc84', dn: '#ff6b6b', mut: '#8a9a8e', warn: '#e6c34a', scr: '#7aa7ff', que: '#c792ea' };
      const root = el('div', { position: 'fixed', right: '12px', bottom: '12px', width: '460px', maxHeight: '78vh', overflow: 'auto',
        zIndex: '2147483647', background: 'rgba(11,15,12,.96)', color: '#e8efe9', font: '12px/1.45 -apple-system,system-ui,sans-serif',
        border: '1px solid #2a3a2f', borderRadius: '10px', padding: '8px', boxShadow: '0 4px 18px rgba(0,0,0,.5)' });
      const head = el('div', { display: 'flex', gap: '6px', alignItems: 'center' });
      head.appendChild(el('b', { marginRight: 'auto', fontSize: '13px' }, `HAKA Live ${VER} (paper)`));
      const btn = (t, fn, st) => { const b = el('button', Object.assign({ background: '#121a14', color: '#e8efe9', border: '1px solid #2a3a2f', borderRadius: '6px', padding: '2px 7px', cursor: 'pointer', font: 'inherit' }, st || {}), t); b.onclick = fn; return b; };
      const bSound = btn('Suara: off', () => { sound = !sound; bSound.textContent = 'Suara: ' + (sound ? 'on' : 'off');
        if (sound && !ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } });
      const bTrade = btn('', () => window.hakaTrading(!tradingOn));
      const body = el('div');
      const bMin = btn('–', () => { body.style.display = body.style.display === 'none' ? '' : 'none'; });
      const bDash = btn('Dashboard', () => dashOpen(), { borderColor: '#5A4A22', color: '#F2B544' });
      const bNotif = btn('Notif: off', async () => {
        if (!window.Notification) { console.warn('[HAKA] browser tidak mendukung notifikasi'); return; }
        if (!notifOn && Notification.permission !== 'granted') { try { await Notification.requestPermission(); } catch (e) {} }
        notifOn = !notifOn && Notification.permission === 'granted';
        try { localStorage.setItem('hakaNotif', notifOn ? '1' : '0'); } catch (e) {}
        bNotif.textContent = notifOn ? 'Notif: on' : 'Notif: off';
        if (notifOn) notify('HAKA', 'Notifikasi aktif');
      });
      head.append(bDash, bNotif, bSound, bTrade, bMin);
      const sec = (title, color) => { const h = el('div', { color: color || C.mut, fontWeight: '600', borderTop: '1px solid #223026', margin: '6px 0 2px', paddingTop: '4px' }, title); const c = el('div'); body.append(h, c); return [h, c]; };
      const stat = el('div', { color: C.mut, margin: '4px 0' }), acct = el('div', { margin: '4px 0' });
      body.append(stat, acct);
      const [, wl] = sec('Watchlist orderbook'); wl.style.fontFamily = 'ui-monospace,Menlo,monospace'; wl.style.fontSize = '11px';
      const hPosWrap = el('div', { display: 'flex', alignItems: 'center', gap: '8px', borderTop: '1px solid #223026', margin: '6px 0 2px', paddingTop: '4px' });
      const hPos = el('span', { color: C.mut, fontWeight: '600', marginRight: 'auto' }, 'Posisi terbuka');
      const clickCut = t => {
        const now = Date.now();
        if (cutConfirm.t === t && now < cutConfirm.until) { cutConfirm = { t: '', until: 0 }; if (t === '*') window.hakaCutAll(); else window.hakaCut(t); }
        else cutConfirm = { t, until: now + 4000 };
        render();
      };
      const bCutAll = btn('Cut semua', () => clickCut('*'), { fontSize: '11px' });
      hPosWrap.append(hPos, bCutAll);
      const posEl = el('div'), pendEl = el('div');
      body.append(hPosWrap, posEl, pendEl);
      const [, logEl] = sec('Log trading (alasan beli/jual)');
      const [, histEl] = sec('Riwayat transaksi selesai');
      const [hScr, scrEl] = sec('Screener semua saham (info, bukan sinyal beli)', C.scr);
      root.append(head, body); document.body.appendChild(root);

      const kfmt = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : f(n);
      const lvTxt = l => (l.res ? `  R${f(l.res.px)} ${kfmt(l.res.lot)} (${l.res.x.toFixed(0)}x)` : '') + (l.sup ? `  S${f(l.sup.px)} ${kfmt(l.sup.lot)} (${l.sup.x.toFixed(0)}x ${l.sup.major ? 'major' : 'minor'})` : '');
      const posRows = new Map();                  // baris posisi dipertahankan antar render supaya tombol Cut tidak hilang saat diklik
      const sum = a => a.reduce((x, y) => x + y.pnl, 0);
      function render() {
        const quiet = (Date.now() - S.lastAt) / 1000, clock = localSec();
        const mkt = clock >= 9 * 3600 + 2 * 60 && clock <= 15 * 3600 + 50 * 60;
        const wt = [...books.keys()].filter(watched).sort();
        bTrade.textContent = tradingOn ? 'Stop trade' : 'Start trade';
        bTrade.style.background = tradingOn ? '#121a14' : '#3a1b1b';
        bCutAll.textContent = cutConfirm.t === '*' && Date.now() < cutConfirm.until ? 'Yakin cut semua?' : 'Cut semua';
        stat.textContent = '';
        stat.append(el('span', { color: quiet < 15 ? C.up : (mkt ? C.dn : C.warn) }, quiet < 15 ? '● live' : (mkt ? '● tidak ada baris baru ' + f(quiet) + ' dtk' : '● menunggu')),
                    el('span', null, `  | baris ${f(S.rows)} | terakhir ${S.lastRow} | orderbook ${wt.length} saham | sinyal ${S.nSig}` + (S.reattach ? ` | tabel dibuat ulang ${S.reattach}x` : '')));
        if (skews.length >= 20) stat.append(el('div', { color: lagBlocked() ? C.dn : C.mut, fontWeight: lagBlocked() ? '600' : '400' },
          `Running trade tertinggal ${lagNow().toFixed(0)} dtk dari jam WIB` + (lagBlocked() ? ` (> ${cfg.maxLagSec} dtk): ENTRY BARU DITAHAN. Refresh halaman lalu ketik eval(localStorage.hakaSrc)` : '')));
        if (!inWindowNow()) stat.append(el('div', { color: C.mut }, 'Di luar jam sinyal (09:00-15:50): tanpa entry dan stop; nilai posisi memakai harga transaksi terakhir (penutupan).'));
        if (flowNow && flowNow.n > 0) stat.append(el('div', { color: autoStop ? C.dn : C.mut, fontWeight: autoStop ? '600' : '400' },
          `Pasar ${cfg.flowWin} dtk: beli ${f(flowNow.buyShare * 100)}% / jual ${f(flowNow.sellShare * 100)}% (${f(flowNow.n)} trx) | watchlist net jual ${flowNow.ow}/${flowNow.tw}` + (autoStop ? ' | AUTO-STOP: menunggu pembeli kembali' : '')));
        if (!tradingOn) stat.append(el('div', { color: C.dn, fontWeight: '600' }, 'TRADING DIHENTIKAN: tidak ada entry baru' + (cfg.manageWhenStopped ? ' (posisi terbuka tetap dijaga)' : ' (posisi terbuka tidak dijaga)')));
        if (restored) stat.append(el('div', { color: C.mut }, 'Dipulihkan dari penyimpanan: ' + restored));
        if (window.__hakaLoaderMsg) stat.append(el('div', { color: window.__hakaLoaderErr ? C.warn : C.mut }, window.__hakaLoaderMsg));
        if (Object.keys(cfgOver).length) stat.append(el('div', { color: C.mut }, 'Override cfg: ' + Object.entries(cfgOver).map(([k, v]) => `${k}=${v}`).join(', ')));
        if (S.gap) stat.append(el('div', { color: C.warn }, `Running trade melompat ${S.gap}x (baris masuk lebih cepat dari yang terbaca; sebagian transaksi mungkin terlewat)`));
        if (saveErr) stat.append(el('div', { color: C.warn }, 'Penyimpanan gagal, jalankan hakaExport() sebagai cadangan: ' + saveErr.slice(0, 60)));
        if (!wt.length) stat.append(el('div', { color: C.warn }, 'Panel orderbook tidak terbaca. Buka halaman Orderbook (yang ada Running Trade di kanan).'));
        if (S.old > 50 && S.rows === 0) stat.append(el('div', { color: C.warn }, 'Baris diabaikan: jam komputer beda dengan jam bursa. Cek zona waktu Mac (WIB).'));
        if (S.tot > 200) stat.append(el('div', null, `Action vs arah harga: ${f(S.agree / S.tot * 100)}% (n=${f(S.tot)})`));
        let unr = 0;
        for (const [t, p] of pos) unr += p.lots * markPx(t, p) * 100 - p.cost;
        const tot = sum(hist), td = hist.filter(h => h.day === today()), w = hist.filter(h => h.pnl > 0).length;
        acct.textContent = `Nilai akun Rp${f(cfg.capital + tot + unr)} | total sejak awal Rp${f(tot)} (${hist.length} trx, win ${hist.length ? f(w / hist.length * 100) + '%' : '-'}) | hari ini Rp${f(sum(td))} (${td.length}) | berjalan Rp${f(unr)} | stop ${S.stops}x`;
        stat.append(el('div', { color: C.mut }, `Jurnal sinyal: ${jr.length} tercatat, ${jrOpen.length} masih dilacak (hakaJournalExport() untuk mengunduh)`));
        wl.textContent = '';
        for (const t of wt) { const l = latest(t), p = lastPct.get(t) || {}, ri = activeRally(t), ea = eaten.get(t);
          const dO = deplNow(t, 'o', l), dB = deplNow(t, 'b', l), lm = ri && ri.ref && ri.ref.px === l.off ? l.ol / ri.ref.pk * 100 : null, lmB = ri && ri.ref && (ri.ref.b + ri.ref.s) ? ri.ref.b / (ri.ref.b + ri.ref.s) * 100 : null;
          const hot = ri || ea || dO >= 50 || dB >= 50;
          const tags = [ri ? `RALLY-IND@${f(ri.level)} (bid ${kfmt(ri.lot)}) offer ${f(l.off)} sisa ${lm === null ? '-' : f(lm) + '%'} (beli ${lmB === null ? '-' : f(lmB) + '%'}), HAKA saat sisa <= ${cfg.lmRemainPct}%` : '', ea ? `OFFER ${f(ea.oldOff)} DIHABISI: tunggu bid >= ${kfmt(thickLot(t))}` : '',
                        hasF(l) && thickB(l) && fLow(l.fb, l) ? 'WHALE-BID' : '', hasF(l) && thickB(l) && fHigh(l.fb, l) ? 'RITEL-BID' : '',
                        hasF(l) && thickO(l) && fLow(l.fo, l) ? 'WHALE-OFFER' : '', activeBrk(t) ? 'BREAKOUT' : '', activeSB(t) ? 'SUP-JEBOL' : ''].filter(Boolean).join(' ');
          wl.append(el('div', { color: hot ? C.warn : C.mut },
            `${t.padEnd(5)} ${f(l.bid)}/${f(l.off)}  antre ${f(l.bl)}/${f(l.ol)}  frek ${f(l.fb)}/${f(l.fo)}  offer -${f(dO)}% bid -${f(dB)}% (${cfg.eatWin}dtk)  ${tags}${lvTxt(l)}`
            + (p.aPx ? `  [offer ${f(p.aPx)} dihabisi @${hms(p.aS)}]` : '') + (p.iPx ? `  [bid ${f(p.iPx)} dihabisi @${hms(p.iS)}]` : ''))); }
        hPos.textContent = `Posisi terbuka ${pos.size}/${cfg.maxPos}` + (pend.size ? ` | antre ${pend.size}` : '');
        for (const [t, p] of pos) {
          let r = posRows.get(t);
          if (!r) {
            const div = el('div', { margin: '2px 0' }), line = el('div', { display: 'flex', gap: '6px', alignItems: 'center' });
            const txt = el('span', { marginRight: 'auto' }), b = btn('Cut', () => clickCut(t), { fontSize: '11px', padding: '0 6px' });
            line.append(txt, b);
            const why = el('div', { color: C.mut, fontSize: '11px' });
            div.append(line, why); posEl.append(div);
            r = { div, txt, why, b }; posRows.set(t, r);
          }
          const px = markPx(t, p), u = (p.lots * px * 100 / p.cost - 1) * 100, h = hw.get(t), bkx = activeBrk(t);
          r.txt.style.color = u >= 0 ? C.up : C.dn;
          r.txt.textContent = `${t}  ${f(p.lots)} lot @${f(p.entry)}  ${inWindowNow() ? 'bid' : 'terakhir'} ${f(px)}  ${u >= 0 ? '+' : ''}${u.toFixed(2)}%  stop ${f(p.entry * (1 - cfg.stopPct / 100))}`
            + (bkx ? `  [BREAKOUT ${f(bkx.level)}: HOLD]` : '') + (h ? (h.phase === 'watch' ? '  [PANTAU BID]' : '  [SIAGA TAKE PROFIT]') : '');
          r.why.textContent = `masuk ${hms(p.t)}${p.day !== today() ? ' (' + p.day + ')' : ''}: ${p.why} | ${MODE[p.mode] || p.mode}`;
          r.b.textContent = cutConfirm.t === t && Date.now() < cutConfirm.until ? 'Yakin?' : 'Cut';
        }
        for (const [t, r] of posRows) if (!pos.has(t)) { r.div.remove(); posRows.delete(t); }
        pendEl.textContent = '';
        for (const [t, q] of pend) pendEl.append(el('div', { color: C.que }, `ANTRI ${t}  ${f(q.lots)} lot @${f(q.price)}  di depan ${f(q.qAhead)}, terjual ${f(q.sold)}  | ${q.why}`));
        logEl.textContent = '';
        if (!logs.length) logEl.append(el('div', { color: C.mut }, 'Menunggu sinyal...'));
        for (const l of logs.slice(0, 12)) logEl.append(el('div', { color: l.cls === 'buy' ? C.up : l.cls === 'sell' ? C.dn : l.cls === 'que' ? C.que : C.mut }, l.txt));
        histEl.textContent = '';
        if (!hist.length) histEl.append(el('div', { color: C.mut }, 'Belum ada.'));
        for (const h of hist.slice(-6).reverse()) histEl.append(el('div', { color: h.pnl >= 0 ? C.up : C.dn },
          `${h.day.slice(5)} ${hms(h.tIn)}→${hms(h.tOut)} ${h.t} ${f(h.lots)} lot ${f(h.entry)}→${f(h.exit)} ${h.ret >= 0 ? '+' : ''}${h.ret.toFixed(2)}% Rp${f(h.pnl)} | masuk: ${h.why} | keluar: ${h.exitTag}`));
        hScr.textContent = `Screener semua saham (info, bukan sinyal beli) | ${scrLogs.length} kejadian`;
        scrEl.textContent = '';
        if (!scrLogs.length) scrEl.append(el('div', { color: C.mut }, 'Belum ada.'));
        for (const l of scrLogs.slice(0, 8)) scrEl.append(el('div', { color: C.scr }, l));
      }
      // ---------------------------------------------------------------- v12: RADAR semua saham dari Running Trade (All Stocks)
      // Tiap transaksi RG masuk ke radar: nilai/frekuensi per menit, HAKA vs HAKI, high/low sejak script jalan, lot jual per harga.
      const uniSet = () => { const u = String(cfg.universe || '').toUpperCase().split(/[\s,]+/).filter(Boolean); return u.length ? new Set(u) : null; };
      function radarAdd(r) {
        let R = radar.get(r.ticker);
        if (!R) { R = { t: r.ticker, px: r.price, firstPx0: r.price, pct: null, hi: r.price, lo: r.price, hiS: r.sec, loS: r.sec, firstS: r.sec, v: 0, n: 0, b: 0, s: 0, mins: new Map(), lv: new Map() }; radar.set(r.ticker, R); }
        const val = r.price * r.lot * 100;
        R.px = r.price; if (r.pct !== null && r.pct !== undefined) R.pct = r.pct; R.lastS = r.sec;
        if (r.price > R.hi) { R.hi = r.price; R.hiS = r.sec; }
        if (r.price < R.lo) { R.lo = r.price; R.loS = r.sec; }
        R.v += val; R.n++;
        if (r.side === 'B') R.b += val; else if (r.side === 'S') R.s += val;
        const mi = Math.floor(r.sec / 60);
        let m = R.mins.get(mi);
        if (!m) { m = { v: 0, n: 0, b: 0, s: 0, o: r.price, hi: r.price, lo: r.price }; R.mins.set(mi, m); if (R.mins.size > 40) for (const k of R.mins.keys()) if (k < mi - 35) R.mins.delete(k); }
        m.v += val; m.n++; if (r.side === 'B') m.b += val; else if (r.side === 'S') m.s += val;
        if (r.price > m.hi) m.hi = r.price; if (r.price < m.lo) m.lo = r.price;
        if (r.side === 'S') {                     // HAKI: lot dijual di harga ini (untuk deteksi support)
          let L = R.lv.get(r.price); if (!L) { L = { s: 0, from: r.sec }; R.lv.set(r.price, L); }
          if (r.sec - L.from > 300) { L.s = 0; L.k = 0; L.from = r.sec; }
          L.s += r.lot; L.k = (L.k || 0) + 1; L.at = r.sec;
          if (R.lv.size > 30) for (const [k, x] of R.lv) if (r.sec - x.at > 300) R.lv.delete(k);
        }
      }
      function radarSnap() {
        const U = uniSet(), now = water, mi = Math.floor(now / 60), out = [];
        let adv = 0, dec = 0, flat = 0, totV = 0;
        for (const R of radar.values()) {
          if (U && !U.has(R.t)) continue;
          if (now - (R.lastS || 0) > 1800 && R.n < 3) continue;
          let v5 = 0, n5 = 0, b5 = 0, s5 = 0, v30 = 0, lo2 = Infinity, o10 = null;
          for (const [k, m] of R.mins) {
            const age = mi - k;
            if (age < 0 || age > 30) continue;
            v30 += m.v;
            if (age < 5) { v5 += m.v; n5 += m.n; b5 += m.b; s5 += m.s; }
            if (age < 2 && m.lo < lo2) lo2 = m.lo;
            if (age <= 10 && (o10 === null || k < o10.k)) o10 = { k, px: m.o };
          }
          const spanMin = Math.max(5, Math.min(30, (now - R.firstS) / 60)), base5 = v30 / spanMin * 5;
          const spike = base5 > 0 ? v5 / base5 : 0, bs = b5 + s5 ? b5 / (b5 + s5) : 0.5, tk = tick(R.hi);
          const gain10 = o10 ? (R.px / o10.px - 1) * 100 : 0;
          const tags = [], warm = now - R.firstS >= 300;   // high/low baru bermakna setelah >= 5 menit data
          const rv = rally.get(R.t);
          if (rv) tags.push('RALLY');
          if (gain10 >= cfg.radarRallyPct && bs >= cfg.radarBuyShare) tags.push('NAIK CEPAT');
          if (!warm) { /* belum cukup data untuk breakout */ }
          else if (R.px >= R.hi && now - R.hiS <= 60 && bs >= cfg.radarBuyShare && R.hi > R.firstPx0) tags.push('BREAKOUT');
          else if (R.px >= R.hi - tk && bs >= cfg.radarBuyShare - 0.05 && v5 >= cfg.radarMinVal5 / 2) tags.push('MAU BREAKOUT');
          let sup = null;
          for (const [px, L] of R.lv) if (now - L.at <= 300 && now - L.from >= 60 && (L.k || 0) >= 5 && px <= R.px && L.s * px * 100 >= cfg.radarSupVal && (!sup || L.s > sup.s)) sup = { px, s: L.s, k: L.k };
          if (sup && lo2 >= sup.px) tags.push('DISUPPORT');
          if (pos.has(R.t)) tags.push('DIPEGANG');
          if (R.pct > 0) adv++; else if (R.pct < 0) dec++; else if (R.pct === 0) flat++;
          totV += R.v;
          out.push({ t: R.t, px: R.px, pct: R.pct, hi: R.hi, lo: R.lo, v: R.v, v5, n5, spike, bs, gain10, sup, tags, since: R.firstS });
        }
        const top = (arr, k, n) => arr.slice().sort((a, b) => b[k] - a[k]).slice(0, n || cfg.radarTop);
        return {
          adv, dec, flat, totV, n: out.length,
          aktif: top(out, 'v5'),
          lonjak: top(out.filter(x => x.v5 >= cfg.radarMinVal5 && x.spike >= cfg.radarSpikeMin), 'spike'),
          breakout: top(out.filter(x => x.tags.includes('BREAKOUT') || x.tags.includes('MAU BREAKOUT')), 'v5'),
          support: top(out.filter(x => x.tags.includes('DISUPPORT')), 'v5'),
          rally: top(out.filter(x => x.tags.includes('RALLY') || x.tags.includes('NAIK CEPAT')), 'gain10'),
          since: Math.min(...out.map(x => x.since), water || 0),
        };
      }

      // ---------------------------------------------------------------- v12: notifikasi (bunyi + pop-up macOS)
      let notifOn = false;
      try { notifOn = localStorage.getItem('hakaNotif') === '1' && window.Notification && Notification.permission === 'granted'; } catch (e) {}
      try { bNotif.textContent = notifOn ? 'Notif: on' : 'Notif: off'; } catch (e) {}
      const notify = (title, body) => {
        if (!notifOn) return;
        try { const n = new Notification(title, { body, tag: title + body.slice(0, 20), silent: false }); setTimeout(() => n.close(), 15000); } catch (e) {}
      };
      const say0 = say;
      say = function (cls, txt, t) {
        say0(cls, txt, t);
        if (cls === 'buy') notify('HAKA: BELI', txt);
        else if (cls === 'sell') notify('HAKA: KELUAR', txt);
        else if (/INDIKASI RALLY|AUTO STOP|AUTO START/.test(txt)) notify('HAKA: info', txt);
        if (dash.win && !dash.win.closed) dash.flash = txt;
      };

      // ---------------------------------------------------------------- v12: jendela DASHBOARD (dibuka dari tab Stockbit, diisi tiap detik)
      const dash = MEM.dash || (MEM.dash = { win: null, flash: '' });
      const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
      const pctTxt = x => x === null || x === undefined ? '-' : (x > 0 ? '+' : '') + x.toFixed(2).replace('.', ',') + '%';
      const rp = n => n >= 1e12 ? (n / 1e12).toFixed(2).replace('.', ',') + ' T' : n >= 1e9 ? (n / 1e9).toFixed(1).replace('.', ',') + ' M' : n >= 1e6 ? Math.round(n / 1e6) + ' jt' : f(n);
      const DCSS = `*{box-sizing:border-box}body{margin:0;background:#0B0F0D;color:#E6ECE8;font:14px/1.45 -apple-system,system-ui,Inter,sans-serif}
.wrap{max-width:1500px;margin:0 auto;padding:16px 20px 40px;display:flex;flex-direction:column;gap:16px}
header{display:flex;flex-wrap:wrap;align-items:center;gap:10px 18px}h1{margin:0;font-size:20px;letter-spacing:.5px}h1 b{color:#F2B544}
.pill{padding:4px 10px;border-radius:999px;font-size:12px;border:1px solid #2C3A33;color:#C9D4CE}.live{color:#3DD68C;border-color:#2C4A3A}.warn{color:#F2B544;border-color:#5A4A22}.bad{color:#FF8A8A;border-color:#5A2A2A}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}.card{background:#121815;border:1px solid #223029;border-radius:12px;padding:14px;min-width:0}
.k{color:#8FA39A;font-size:11px;letter-spacing:1px;text-transform:uppercase}.big{font-size:26px;font-weight:700}.up{color:#3DD68C}.dn{color:#FF8A8A}.mut{color:#8FA39A}.amb{color:#F2B544}.blu{color:#8DB4FF}
.bar{height:8px;border-radius:5px;background:#3A1F22;overflow:hidden;margin-top:6px}.bar i{display:block;height:100%;background:#3DD68C}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px}h2{margin:0 0 8px;font-size:15px}
table{width:100%;border-collapse:collapse;font-size:12.5px}td,th{padding:5px 6px;border-bottom:1px solid #1A2420;text-align:right;white-space:nowrap}th{color:#8FA39A;font-weight:500}td:first-child,th:first-child{text-align:left;font-weight:700}
.tag{display:inline-block;padding:1px 6px;border-radius:5px;font-size:11px;font-weight:600;margin:1px 2px 1px 0;background:#1A2420;color:#C9D4CE}.t-RALLY,.t-DIPEGANG{background:#3A2E10;color:#F2B544}.t-BREAKOUT,.t-MAU{background:#152238;color:#8DB4FF}.t-DISUPPORT,.t-NAIK{background:#13261C;color:#3DD68C}
.log div{padding:3px 0;border-bottom:1px solid #1A2420;font-size:12.5px}.mono{font-family:ui-monospace,Menlo,monospace}.empty{color:#8FA39A;font-size:12.5px;padding:6px 0}
.flash{background:#2A2312;border:1px solid #5A4A22;color:#F2B544;border-radius:10px;padding:8px 12px}`;
      function dashOpen() {
        if (dash.win && !dash.win.closed) { dash.win.focus(); return; }
        const w = window.open('', 'hakaDashboard', 'width=1440,height=900');
        if (!w) { console.warn('[HAKA] pop-up diblokir Safari. Izinkan pop-up untuk terminal.stockbit.com lalu klik Dashboard lagi.'); say('info', 'Dashboard gagal dibuka: pop-up diblokir. Izinkan pop-up untuk terminal.stockbit.com', water); return; }
        w.document.open();
        w.document.write('<!doctype html><html lang="id"><head><meta charset="utf-8"><title>HAKA Dashboard</title><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div class="wrap" id="root">Memuat...</div></body></html>');
        w.document.close();
        const st = w.document.createElement('style'); st.textContent = DCSS; w.document.head.appendChild(st);
        dash.win = w; dashRender();
      }
      const tagHtml = tags => tags.map(g => `<span class="tag t-${esc(g.split(' ')[0])}">${esc(g)}</span>`).join('');
      const radarTable = (rows, cols) => rows.length ? `<table><thead><tr><th>Kode</th>${cols.map(c => `<th>${c[0]}</th>`).join('')}</tr></thead><tbody>${rows.map(x =>
        `<tr><td>${esc(x.t)}</td>${cols.map(c => `<td class="${c[2] ? c[2](x) : ''}">${c[1](x)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<div class="empty">Belum ada.</div>';
      function dashRender() {
        const w = dash.win;
        if (!w || w.closed) return;
        const rootEl = w.document.getElementById('root'); if (!rootEl) return;
        const rs = radarSnap(), fs = flowNow, clock = localSec(), quiet = (Date.now() - S.lastAt) / 1000;
        let unr = 0; for (const [t, p] of pos) unr += p.lots * markPx(t, p) * 100 - p.cost;
        const tot = sum(hist), td = hist.filter(h => h.day === today());
        const cPct = x => x.pct > 0 ? 'up' : x.pct < 0 ? 'dn' : 'mut';
        const colPx = ['Harga', x => f(x.px)], colPct = ['%', x => pctTxt(x.pct), cPct], colV5 = ['Nilai 5m', x => rp(x.v5)], colBs = ['Beli', x => f(x.bs * 100) + '%', x => x.bs >= 0.6 ? 'up' : x.bs <= 0.4 ? 'dn' : 'mut'];
        const colTag = ['Tanda', x => tagHtml(x.tags)];
        const sigRows = [...books.keys()].filter(watched).sort().map(t => {
          const l = latest(t), ri = activeRally(t), ea = eaten.get(t);
          const lm = ri && ri.ref && ri.ref.px === l.off ? l.ol / ri.ref.pk * 100 : null;
          const st = pos.has(t) ? 'DIPEGANG' : ri ? `RALLY @${f(ri.level)}: offer ${f(l.off)} sisa ${lm === null ? '-' : f(lm) + '%'}` : ea ? `offer ${f(ea.oldOff)} dihabisi, tunggu bid` : '-';
          return `<tr><td>${esc(t)}</td><td>${f(l.bid)} / ${f(l.off)}</td><td>${f(l.bl)} / ${f(l.ol)}</td><td>${f(l.fb)} / ${f(l.fo)}</td><td class="${ri || pos.has(t) ? 'amb' : 'mut'}" style="text-align:left">${esc(st)}</td></tr>`;
        });
        const posRowsH = [...pos].map(([t, p]) => {
          const px = markPx(t, p), u = (p.lots * px * 100 / p.cost - 1) * 100, h = hw.get(t), bk = activeBrk(t);
          const stt = bk ? 'BREAKOUT HOLD' : h ? (h.phase === 'watch' ? 'PANTAU BID' : 'SIAGA TP') : 'NORMAL';
          return `<div class="card" style="padding:10px"><div><b>${esc(t)}</b> <span class="mono">${f(p.lots)} lot @${f(p.entry)} · ${f(px)}</span> <b class="${u >= 0 ? 'up' : 'dn'}">${u >= 0 ? '+' : ''}${u.toFixed(2)}%</b> <span class="tag">${stt}</span></div><div class="mut" style="font-size:12px">${esc(p.why)} · stop ${f(p.entry * (1 - cfg.stopPct / 100))}</div></div>`;
        }).join('') || '<div class="empty">Tidak ada posisi.</div>';
        const vers = {}; for (const h of hist) { const k = h.ver || '?'; const g = vers[k] || (vers[k] = { n: 0, w: 0, r: 0 }); g.n++; if (h.pnl > 0) g.w++; g.r += h.ret; }
        const verH = Object.entries(vers).map(([k, g]) => `<tr><td>${esc(k)}</td><td>${g.n}</td><td>${f(g.w / g.n * 100)}%</td><td class="${g.r >= 0 ? 'up' : 'dn'}">${(g.r / g.n).toFixed(2)}%</td></tr>`).join('');
        const live = quiet < 15;
        rootEl.innerHTML = `
<header><h1>HAKA <b>DASHBOARD</b></h1>
<span class="pill ${live ? 'live' : 'bad'}">${live ? '● LIVE ' + esc(S.lastRow) : '● tidak ada data ' + f(quiet) + ' dtk'}</span>
<span class="pill ${tradingOn ? 'live' : 'bad'}">${tradingOn ? 'ENTRY DIIZINKAN' : 'TRADING DIHENTIKAN' + (autoStop ? ' (auto)' : '')}</span>
<span class="pill mono">${esc(VER)}</span>
<span class="pill">${cfg.universe ? 'Universe: ' + uniSet().size + ' saham' : 'Universe: semua saham'}</span>
<span class="pill warn">High/low sejak ${hms(rs.since || water)}</span></header>
${dash.flash ? `<div class="flash">${esc(dash.flash)}</div>` : ''}
<div class="grid">
<div class="card"><div class="k">Arus pasar ${cfg.flowWin} dtk</div><div class="big ${fs && fs.buyShare >= 0.5 ? 'up' : 'dn'}">${fs && fs.n ? f(fs.buyShare * 100) + '% beli' : '-'}</div><div class="bar"><i style="width:${fs && fs.n ? f(fs.buyShare * 100) : 50}%"></i></div><div class="mut" style="font-size:12px;margin-top:6px">${fs ? f(fs.n) : 0} transaksi · auto-stop jual ≥ ${f(cfg.flowSellShare * 100)}%</div></div>
<div class="card"><div class="k">Sebaran (saham terpantau)</div><div class="big"><span class="up">${rs.adv}</span> / <span class="dn">${rs.dec}</span> / <span class="mut">${rs.flat}</span></div><div class="mut" style="font-size:12px">naik / turun / tetap dari ${rs.n} saham di running trade</div></div>
<div class="card"><div class="k">Nilai transaksi terbaca</div><div class="big">Rp${rp(rs.totV)}</div><div class="mut" style="font-size:12px">${f(S.rows)} baris · ${S.gap ? 'melompat ' + S.gap + 'x' : 'tanpa lompatan'}</div></div>
<div class="card"><div class="k">Akun paper</div><div class="big">Rp${f(cfg.capital + tot + unr)}</div><div style="font-size:12px"><span class="${sum(td) >= 0 ? 'up' : 'dn'}">Hari ini Rp${f(sum(td))} (${td.length})</span> · berjalan Rp${f(unr)} · slot ${pos.size}/${cfg.maxPos}</div></div>
</div>
<div class="cols">
<div class="card"><h2>Paling ramai (5 menit)</h2>${radarTable(rs.aktif, [colPx, colPct, colV5, ['Frek', x => f(x.n5)], colBs, colTag])}</div>
<div class="card"><h2>Lonjakan transaksi</h2><div class="mut" style="font-size:12px;margin-bottom:4px">Nilai 5 menit ≥ ${cfg.radarSpikeMin}x rata-rata 30 menit</div>${radarTable(rs.lonjak, [colPx, colPct, colV5, ['x rata2', x => x.spike.toFixed(1)], colBs])}</div>
</div>
<div class="cols">
<div class="card"><h2>Breakout / mau breakout</h2>${radarTable(rs.breakout, [colPx, ['High', x => f(x.hi)], colPct, colBs, colTag])}</div>
<div class="card"><h2>Sedang disupport</h2>${radarTable(rs.support, [colPx, ['Level', x => f(x.sup.px)], ['Lot dijual', x => f(x.sup.s) + ' (' + x.sup.k + 'x)'], colPct, colBs])}</div>
<div class="card"><h2>Rally</h2>${radarTable(rs.rally, [colPx, ['10 mnt', x => pctTxt(x.gain10), x => x.gain10 >= 0 ? 'up' : 'dn'], colPct, colBs, colTag])}</div>
</div>
<div class="cols">
<div class="card"><h2>Sinyal orderbook v11 (${sigRows.length} saham)</h2>${sigRows.length ? `<table><thead><tr><th>Kode</th><th>Bid / Offer</th><th>Antre lot</th><th>Frek</th><th style="text-align:left">Status</th></tr></thead><tbody>${sigRows.join('')}</tbody></table>` : '<div class="empty">Belum ada panel orderbook terbaca.</div>'}</div>
<div class="card"><h2>Posisi paper (${pos.size}/${cfg.maxPos})</h2><div style="display:flex;flex-direction:column;gap:8px">${posRowsH}</div></div>
</div>
<div class="cols">
<div class="card log"><h2>Log keputusan</h2>${logs.slice(0, 14).map(l => `<div class="${l.cls === 'buy' ? 'up' : l.cls === 'sell' ? 'dn' : l.cls === 'que' ? 'blu' : 'mut'}">${esc(l.txt)}</div>`).join('') || '<div class="empty">Menunggu sinyal...</div>'}</div>
<div class="card"><h2>Riwayat & versi aturan</h2>${verH ? `<table><thead><tr><th>Versi</th><th>Trx</th><th>Win</th><th>Rata2</th></tr></thead><tbody>${verH}</tbody></table>` : '<div class="empty">Belum ada transaksi selesai.</div>'}
${hist.slice(-6).reverse().map(h => `<div style="font-size:12px;margin-top:4px" class="${h.pnl >= 0 ? 'up' : 'dn'}">${esc(h.day.slice(5))} ${hms(h.tIn)}→${hms(h.tOut)} ${esc(h.t)} ${f(h.entry)}→${f(h.exit)} ${h.ret >= 0 ? '+' : ''}${h.ret.toFixed(2)}% · ${esc(h.exitTag)}</div>`).join('')}</div>
</div>
<div class="mut" style="font-size:12px">Paper trading saja. Data dibaca dari layar Stockbit kamu; tidak ada order sungguhan.</div>`;
      }

      const loopRender = () => { if (stopped) return; watchBody(); sampleLag(); checkFlow(); render(); try { dashRender(); } catch (e) { console.warn('[HAKA] dashboard', e); } if (dirty) saveState(); if (jrDirty) saveJournal(); window.__hakaBeatR = Date.now(); timer = setTimeout(loopRender, inMarket() ? 1000 : 5000); };
      loopRender();

      // ---------------------------------------------------------------- perintah Console
      window.__hakaLive = true;
      window.hakaDashboard = () => dashOpen();
      window.hakaRadar = () => radarSnap();
      window.hakaSet = (k, v) => {                // v11: ubah angka cfg dan simpan (tetap berlaku setelah aturan diganti)
        if (k === undefined) { console.table(cfgOver); return { ...cfgOver }; }
        if (!(k in cfg)) { console.warn(`[HAKA] cfg.${k} tidak ada`); return false; }
        cfg[k] = v; cfgOver[k] = v;
        try { localStorage.setItem(KEY_O, JSON.stringify(cfgOver)); } catch (e) {}
        say('info', `ATURAN: cfg.${k} = ${JSON.stringify(v)}`, water); render(); return true;
      };
      window.hakaUnset = k => { delete cfgOver[k]; try { localStorage.setItem(KEY_O, JSON.stringify(cfgOver)); } catch (e) {} console.log(`[HAKA] cfg.${k} kembali ke nilai file setelah aturan dimuat ulang`); };
      window.hakaMemReset = () => { window.__hakaMem = null; console.log('[HAKA] memori jangka pendek dibuang; berlaku saat aturan dimuat ulang (posisi tetap)'); };
      window.hakaTrading = on => setTrading(on, false);
      window.hakaCut = t => {
        t = String(t).toUpperCase();
        let did = false;
        if (pend.has(t)) { pend.delete(t); say('info', `${t} antrean dibatalkan manual`, water); did = true; saveState(); }
        if (cutPos(t, 'CUT MANUAL', 'MANUAL', water)) did = true;
        if (!did) console.warn(`[HAKA] tidak ada posisi atau antrean ${t}`);
        render(); return did;
      };
      window.hakaCutAll = () => {
        let n = 0;
        for (const t of [...pend.keys()]) { pend.delete(t); n++; }
        for (const t of [...pos.keys()]) if (cutPos(t, 'CUT MANUAL (semua)', 'MANUAL', water)) n++;
        if (n) { say('info', `Cut semua: ${n} posisi/antrean ditutup manual`, water); saveState(); }
        render(); return n;
      };
      function group(keyFn) {
        const g = {};
        for (const h of hist) { const k = keyFn(h); const x = g[k] || (g[k] = { n: 0, menang: 0, total: 0, rataRet: 0 }); x.n++; if (h.pnl > 0) x.menang++; x.total += h.pnl; x.rataRet += h.ret; }
        for (const k of Object.keys(g)) { g[k].winrate = Math.round(g[k].menang / g[k].n * 100) + '%'; g[k].rataRet = +(g[k].rataRet / g[k].n).toFixed(2); g[k].total = Math.round(g[k].total); }
        return g;
      }
      window.hakaStats = () => {
        const r = { perVersi: group(h => h.ver), perCaraMasuk: group(h => h.mode), perCaraKeluar: group(h => h.exitType), perHari: group(h => h.day) };
        for (const k of Object.keys(r)) { console.log(k); console.table(r[k]); }
        return r;
      };
      window.hakaReport = () => {
        console.log(`Selesai ${hist.length} trx, total Rp${f(sum(hist))}, posisi terbuka ${pos.size}, antre ${pend.size}, trading ${tradingOn ? 'ON' : 'OFF'}`);
        return { ...S, posisi: [...pos.keys()], antre: [...pend.keys()], orderbook: [...books.keys()], log: logs.map(l => l.txt), scr: scrLogs.slice(),
                 histN: hist.length, total: sum(hist), trading: tradingOn, hist: hist.slice(), lag: skews.length >= 20 ? lagNow() : null, lagBase: lagB, jurnal: jr.length, autoStop, rally: [...rally.keys()], eaten: [...eaten.keys()], brk: [...brk.keys()], sbreak: [...sbreak.keys()] };
      };
      window.hakaExport = () => {
        const data = JSON.stringify({ v: 1, ver: VER, exported: new Date().toISOString(), hist, pos: [...pos], logs: logs.slice(0, 120) }, null, 1);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
        a.download = `haka_riwayat_${today()}.json`; a.click();
        console.log(`[HAKA] ${hist.length} transaksi diekspor ke Downloads (cadangan; bisa juga dikirim untuk dianalisis)`);
      };
      window.hakaImport = () => {
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json';
        inp.onchange = () => { const rd = new FileReader(); rd.onload = () => { try {
          const j = JSON.parse(rd.result), key = h => [h.t, h.day, h.tIn, h.tOut, h.entry].join('|'), have = new Set(hist.map(key));
          let n = 0; for (const h of j.hist || []) if (!have.has(key(h))) { hist.push(h); n++; }
          hist.sort((a, b) => (a.day + String(a.tOut).padStart(6, '0')).localeCompare(b.day + String(b.tOut).padStart(6, '0')));
          saveHist(); console.log(`[HAKA] ${n} transaksi baru diimpor`); render();
        } catch (e) { console.error('[HAKA] file tidak valid', e); } }; rd.readAsText(inp.files[0]); };
        inp.click();
      };
      window.hakaWipe = ok => {
        if (ok !== 'ya') { console.warn("[HAKA] ini MENGHAPUS semua riwayat. Ketik hakaWipe('ya') kalau yakin."); return; }
        hist = []; pos.clear(); pend.clear(); hw.clear(); cd.clear(); logs = []; scrLogs = [];
        try { localStorage.removeItem(KEY_H); localStorage.removeItem(KEY_S); } catch (e) {}
        render(); console.log('[HAKA] semua riwayat dihapus');
      };
      const jrNum = (x, d = 2) => x === null || x === undefined || isNaN(x) ? null : +x.toFixed(d);
      window.hakaJournal = () => jr.slice();
      window.hakaJournalStats = (opt = {}) => {
        const H = cfg.journalHorizons, mid = H[1] !== undefined ? H[1] : H[0], kind = opt.kind || 'ENTRY';
        let rows = jr.filter(r => r.kind === kind);
        if (opt.clusters !== false) { const seenC = new Set(); rows = rows.filter(r => { if (seenC.has(r.cluster)) return false; seenC.add(r.cluster); return true; }); }
        const mk = () => ({ n: 0, selesai: 0, sum: 0, menang: 0, mfe: 0, mae: 0, up1: 0, dn3: 0, up1dulu: 0 });
        const add = (g, r) => {
          g.n++;
          if (r['r' + mid] !== undefined) {
            g.selesai++; g.sum += r['r' + mid]; if (r['r' + mid] > 0) g.menang++;
            g.mfe += r.mx || 0; g.mae += r.mn || 0;
            if (r.up1 !== null) g.up1++;
            if (r.dn3 !== null) g.dn3++;
            if (r.up1 !== null && (r.dn3 === null || r.up1 < r.dn3)) g.up1dulu++;
          }
        };
        const fmt = g => ({ n: g.n, selesai: g.selesai, ['rata_%_' + mid + 'dtk']: jrNum(g.selesai ? g.sum / g.selesai : null),
          ['win_' + mid + 'dtk']: g.selesai ? Math.round(g.menang / g.selesai * 100) + '%' : '-',
          rata_MFE: jrNum(g.selesai ? g.mfe / g.selesai : null), rata_MAE: jrNum(g.selesai ? g.mae / g.selesai : null),
          'tembus_+1%': g.selesai ? Math.round(g.up1 / g.selesai * 100) + '%' : '-', 'tembus_-3%': g.selesai ? Math.round(g.dn3 / g.selesai * 100) + '%' : '-',
          'naik1%_sebelum_turun3%': g.selesai ? Math.round(g.up1dulu / g.selesai * 100) + '%' : '-' });
        const byDec = {}, grp = { MASUK: mk(), DIBLOK: mk() };
        for (const r of rows) {
          add(byDec[r.decision] || (byDec[r.decision] = mk()), r);
          if (kind === 'ENTRY') add(/^(BELI|ANTRI|ROTASI)$/.test(r.decision) ? grp.MASUK : grp.DIBLOK, r);
        }
        const out = { perKeputusan: {}, ringkas: {} };
        for (const k of Object.keys(byDec)) out.perKeputusan[k] = fmt(byDec[k]);
        if (kind === 'ENTRY') for (const k of Object.keys(grp)) out.ringkas[k] = fmt(grp[k]);
        console.log(kind === 'ENTRY' ? 'Hasil BAYANGAN seandainya masuk di offer lalu keluar di bid (sudah termasuk spread). Satu baris per kelompok kejadian (cluster).'
                                      : 'Perubahan harga bid SETELAH HAKI pada posisi yang dipegang. Angka negatif = harga turun setelah HAKI (jual akan menguntungkan).');
        if (kind === 'ENTRY') { console.log('MASUK vs DIBLOK'); console.table(out.ringkas); }
        console.log('Per keputusan'); console.table(out.perKeputusan);
        return out;
      };
      window.hakaJournalExport = (fmt = 'json') => {
        const H = cfg.journalHorizons, stamp = today();
        let data, name, type;
        if (fmt === 'csv') {
          const cols = ['id', 'day', 's', 't', 'kind', 'decision', 'mode', 'hk', 'hi', 'buyLots', 'sellLots', 'buyVal', 'sellVal', 'ol', 'bl', 'fb', 'fo', 'typF', 'bid', 'off', 'spreadPct', 'tickPct',
            'moved', 'offRefill', 'bidBuild', 'thickB', 'thickO', 'resPx', 'resX', 'resDistPct', 'supPx', 'supX', 'supDistPct', 'brk', 'sbreak', 'slots', 'lag', 'trading', 'held', 'retPos', 'cluster',
            'ref', 'mx', 'mn', 'up1', 'up2', 'up3', 'dn1', 'dn2', 'dn3', ...H.map(h => 'r' + h), 'done', 'incomplete', 'why'];
          const q = v => v === null || v === undefined ? '' : '"' + String(v).replace(/"/g, '""') + '"';
          data = [cols.join(','), ...jr.map(r => cols.map(c => q(r[c])).join(','))].join('\n');
          name = `haka_jurnal_${stamp}.csv`; type = 'text/csv';
        } else {
          data = JSON.stringify({ v: 1, ver: VER, exported: new Date().toISOString(), cfg: { ...cfg }, journal: jr, hist }, null, 1);
          name = `haka_jurnal_${stamp}.json`; type = 'application/json';
        }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click();
        console.log(`[HAKA] ${jr.length} catatan jurnal diekspor ke Downloads (${name})`);
      };
      window.hakaJournalWipe = ok => {
        if (ok !== 'ya') { console.warn("[HAKA] ini MENGHAPUS seluruh jurnal sinyal. Ketik hakaJournalWipe('ya') kalau yakin."); return; }
        jr = []; jrOpen = []; jrLast.clear();
        try { localStorage.removeItem(KEY_J); } catch (e) {}
        console.log('[HAKA] jurnal dihapus'); render();
      };
      window.hakaStop = () => {
        saveHist(); saveState(); saveJournal();
        MEM.sc = { water, closedSec, lastSecSeen }; MEM.lagB = lagB;
        try { if (bc) bc.close(); } catch (e) {}
        stopped = true; obs.disconnect(); clearTimeout(timer); clearTimeout(tBook); clearTimeout(tRT); root.remove(); window.__hakaLive = false;
        console.log('[HAKA Live] berhenti. Riwayat dan posisi tersimpan. Pasang lagi dengan eval(localStorage.hakaSrc)');
      };
      console.log(`[HAKA Live ${VER}] aktif (${term ? 'Stockbit Terminal' : 'halaman lama'}). Running trade:`, heads.join(', '), '| orderbook terbaca:', [...books.keys()].join(', ') || '(belum ada)',
        '|', restored || 'mulai baru', '| trading', tradingOn ? 'ON' : 'OFF');
    }
  }
  if (!window.__hakaLoader) { try { localStorage.setItem('hakaSrc', '(' + HAKA.toString() + ')()'); } catch (e) {} }   // tanpa loader: simpan diri sendiri untuk pasang ulang cepat
  HAKA();
})();
