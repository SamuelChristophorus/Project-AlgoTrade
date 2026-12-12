/*
 * HAKA Loader: tempel SEKALI di Console tab Stockbit Terminal. Setelah itu aturan (haka_live_v11.js) bisa diganti tanpa paste ulang.
 *
 * Cara kerja:
 *  - Tiap 3 detik mengambil haka_live_v11.js dari server kecil di Mac (python3 haka_rules_server.py, port 8765).
 *  - Kalau isinya berubah: cek dulu syntax-nya, hentikan versi lama (hakaStop menyimpan posisi/riwayat/jurnal),
 *    jalankan versi baru. Memori jangka pendek (orderbook 70 dtk, indikasi rally, dll.) ikut dipertahankan.
 *  - Kalau versi baru error saat start, atau berhenti berdetak dalam 10 detik: otomatis balik ke versi sebelumnya.
 *  - Kalau server mati: versi terakhir tetap jalan. Setelah refresh halaman, cukup ketik  eval(localStorage.hakaLoader)
 *    (tanpa server pun jalan: memakai versi terakhir yang tersimpan).
 *
 * Console: hakaPull()            ambil sekarang
 *          hakaLoaderOff()       berhenti mengecek server (engine tetap jalan)
 *          hakaPaste()           cadangan tanpa server: salin isi haka_live_v11.js, lalu jalankan ini
 *          hakaLoadText(teks)    jalankan aturan dari teks
 *          hakaSrcUrl = '...'    ganti alamat server (default http://127.0.0.1:8765/haka_live_v11.js)
 *
 * Paper trading saja. Tidak ada order sungguhan, tidak mengirim data ke mana pun (hanya MENGAMBIL file dari Mac sendiri).
 */
(() => {
  function LOADER() {
    if (window.__hakaLoader) { console.warn('[HAKA Loader] sudah jalan. hakaLoaderOff() dulu kalau mau pasang ulang.'); return; }
    window.__hakaLoader = true;
    const url = () => (window.hakaSrcUrl || 'http://127.0.0.1:8765/haka_live_v11.js');
    const hash = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16).padStart(8, '0').slice(0, 6); };
    let curTag = null, curSrc = null, busy = false, timer = null, off = false, fails = 0, checkT = null;
    const bad = new Set();                       // isi yang pernah gagal: tidak dicoba lagi sampai file berubah
    const say = (m, err) => {
      const t = new Date().toTimeString().slice(0, 8);
      window.__hakaLoaderMsg = `Loader ${t}: ${m}`; window.__hakaLoaderErr = !!err;
      (err ? console.warn : console.log)('[HAKA Loader] ' + m);
    };
    function stopEngine() { try { if (window.__hakaLive && window.hakaStop) window.hakaStop(); } catch (e) { console.warn('[HAKA Loader] hakaStop gagal', e); } window.__hakaLive = false; }
    function start(src, tag) { window.__hakaSrcTag = tag; window.__hakaBeatB = window.__hakaBeatR = 0; (0, eval)(src); }
    function install(src, why) {
      const tag = hash(src);
      if (tag === curTag) return false;
      if (bad.has(tag)) return false;
      try { new Function(src); } catch (e) { bad.add(tag); say(`aturan ${tag} DITOLAK (syntax error: ${e.message}). Tetap pakai ${curTag || '-'}`, true); return false; }
      const prevSrc = curSrc, prevTag = curTag;
      stopEngine();
      try { start(src, tag); }
      catch (e) {
        bad.add(tag); say(`aturan ${tag} error saat start (${e.message}). Balik ke ${prevTag || '-'}`, true);
        stopEngine(); if (prevSrc) { try { start(prevSrc, prevTag); } catch (e2) {} }
        return false;
      }
      curTag = tag; curSrc = src;
      try { localStorage.setItem('hakaSrc', src); localStorage.setItem('hakaSrcTag', tag); } catch (e) {}
      say(`aturan ${tag} aktif (${why})` + (prevTag ? `, menggantikan ${prevTag}` : ''));
      clearTimeout(checkT);
      checkT = setTimeout(() => {                 // sehat? kedua loop engine harus berdetak
        if (curTag !== tag || off) return;
        const now = Date.now(), ok = window.__hakaLive && now - (window.__hakaBeatB || 0) < 10000 && now - (window.__hakaBeatR || 0) < 10000;
        if (ok || !prevSrc) { if (!ok) say(`aturan ${tag} belum berdetak (mungkin masih menunggu tabel Running Trade)`, true); return; }
        say(`aturan ${tag} berhenti berdetak dalam 10 dtk. Balik ke ${prevTag}`, true);
        stopEngine(); try { start(prevSrc, prevTag); curTag = prevTag; curSrc = prevSrc; localStorage.setItem('hakaSrc', prevSrc); localStorage.setItem('hakaSrcTag', prevTag); } catch (e) {}
        bad.add(tag);
      }, 10000);
      return true;
    }
    async function pull() {
      if (busy || off) return; busy = true;
      try {
        const r = await fetch(url() + '?t=' + Date.now(), { cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const src = await r.text();
        if (fails) say(`server tersambung lagi (${url()})`);
        fails = 0;
        install(src, 'dari server');
      } catch (e) {
        fails++;
        if (fails === 1) say(`server tidak terjangkau (${e.message}). Aturan ${curTag || '-'} tetap jalan; dicek lagi berkala`, true);
      } finally { busy = false; }
    }
    const loop = async () => {
      if (off) return; await pull();
      if (fails >= 3 && !window.hakaSrcUrl) { say(`server tidak bisa diakses dari halaman ini (Safari memblokir). Aturan ${curTag || '-'} tetap jalan; ganti aturan pakai hakaPaste()`, !curTag); return; }
      timer = setTimeout(loop, fails ? 5000 : 3000);
    };

    window.hakaPull = () => { fails = 0; return pull(); };
    window.hakaLoadText = src => install(String(src), 'dari teks');
    window.hakaPaste = async () => {              // cadangan tanpa server: salin isi haka_live_v11.js, lalu ketik hakaPaste()
      let src = '';
      try { src = await navigator.clipboard.readText(); } catch (e) {}
      if (!src || src.length < 1000) src = window.prompt('Tempel isi haka_live_v11.js di sini lalu OK') || '';
      if (src.length < 1000) { say('hakaPaste: teks kosong / terlalu pendek, tidak ada yang diganti', true); return false; }
      return install(src, 'dari clipboard');
    };
    window.hakaLoaderOff = () => { off = true; clearTimeout(timer); clearTimeout(checkT); window.__hakaLoader = false; say('berhenti mengecek server; engine tetap jalan'); };

    // mulai: pakai versi tersimpan dulu (langsung jalan walau server mati), lalu cek server
    let saved = null, savedTag = null;
    try { saved = localStorage.getItem('hakaSrc'); savedTag = localStorage.getItem('hakaSrcTag'); } catch (e) {}
    if (saved && savedTag && hash(saved) === savedTag && !window.__hakaLive) install(saved, 'versi tersimpan');
    else if (saved && window.__hakaLive) { curTag = window.__hakaSrcTag || null; curSrc = curTag ? saved : null; }
    loop();
  }
  try { localStorage.setItem('hakaLoader', '(' + LOADER.toString() + ')()'); } catch (e) {}
  LOADER();
})();
