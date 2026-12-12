"""
HAKA web screener: server + dashboard live (tanpa dependensi, taruh sefolder dengan haka_engine.py).
Logika tidak membaca broker: sinyal murni dari nilai dan rasio aggressive buy per emiten per detik.

    python3 haka_server.py                      # server kosong, nunggu POST /trade
    python3 haka_server.py --replay trades.csv  # putar ulang CSV (--speed 10 = 10x lebih cepat)
    python3 haka_server.py --db data/           # simpan trade + sinyal ke data/TANGGAL.db (satu file per hari)

Buka http://localhost:8000

Kirim trade ke engine (satu atau list) lewat:
    POST http://localhost:8000/trade
    {"ts":"09:00:01","ticker":"BBRI","price":5000,"lot":300,"side":"B","board":"RG"}
    (buyer/seller boleh ikut dikirim, tapi diabaikan)
"""
from __future__ import annotations

import argparse
import csv
import json
import queue
import threading
import os
import time
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from haka_engine import HakaEngine, Store, Trade, _parse_ts

lock = threading.Lock()
engine = HakaEngine()
store: Store | None = None
history: list[dict] = []
clients: set[queue.Queue] = set()


def publish(events: list[dict]) -> None:
    """Dipanggil di bawah lock."""
    for e in events:
        history.append(e)
        if store:
            store.log_event(e)
        for q in list(clients):
            q.put(e)
    del history[:-500]


def ingest(rec: dict) -> None:
    t = Trade(
        ts=_parse_ts(str(rec["ts"])), ticker=str(rec["ticker"]).upper(),
        price=float(rec["price"]), lot=int(rec["lot"]),
        buyer=str(rec.get("buyer") or ""), seller=str(rec.get("seller") or ""),
        side=(rec.get("side") or None), board=(rec.get("board") or "RG"),
    )
    with lock:
        if store:
            store.log_trade(t)
        publish(engine.on_trade(t))


def replay_csv(path: str, speed: float) -> None:
    prev_ts = None
    with open(path, newline="") as f:
        for r in csv.DictReader(f):
            ts = _parse_ts(r["ts"])
            if prev_ts is not None and ts > prev_ts:
                time.sleep((ts - prev_ts) / speed)
            prev_ts = ts
            ingest(r)
    with lock:
        publish(engine.flush())
        if store:
            store.commit()
    print("replay selesai")


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):  # diamkan log akses
        pass

    def _origin_ok(self) -> bool:
        """Tanpa header Origin (curl, skrip lokal) boleh. Dari browser hanya stockbit.com."""
        origin = self.headers.get("Origin", "")
        if not origin:
            return True
        host = origin.split("://", 1)[-1].split(":")[0]
        return host == "stockbit.com" or host.endswith(".stockbit.com")

    def _cors(self):
        origin = self.headers.get("Origin", "")
        if origin and self._origin_ok():
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Vary", "Origin")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        if self.path in ("/", "/index.html"):
            body = PAGE.encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif self.path == "/events":
            self._sse()
        else:
            self.send_error(404)

    def _sse(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        q: queue.Queue = queue.Queue()
        with lock:
            snapshot = list(history)
            clients.add(q)
        try:
            for e in snapshot:
                self.wfile.write(f"data: {json.dumps(e)}\n\n".encode())
            self.wfile.flush()
            while True:
                try:
                    e = q.get(timeout=15)
                    self.wfile.write(f"data: {json.dumps(e)}\n\n".encode())
                except queue.Empty:
                    self.wfile.write(b": ping\n\n")
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            with lock:
                clients.discard(q)

    def do_POST(self):
        if self.path != "/trade":
            self.send_error(404)
            return
        if not self._origin_ok():          # blokir website lain yang mencoba menyuntik data
            self.send_error(403)
            return
        try:
            n = int(self.headers.get("Content-Length", 0))
            data = json.loads(self.rfile.read(n))
            for rec in (data if isinstance(data, list) else [data]):
                ingest(rec)
            code, msg = 200, b'{"ok":true}'
        except Exception as ex:  # input salah -> 400
            code, msg = 400, json.dumps({"ok": False, "error": str(ex)}).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(msg)))
        self._cors()
        self.end_headers()
        self.wfile.write(msg)


PAGE = r"""<!doctype html>
<html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>HAKA Screener</title>
<style>
 :root{--bg:#0b0f0c;--card:#121a14;--line:#1f2b22;--fg:#e8efe9;--mut:#8a9a8e;--ok:#3ddc84;--bad:#ff6b6b;--wait:#e6c34a}
 *{box-sizing:border-box} body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.4 system-ui,sans-serif}
 header{display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:14px 18px;border-bottom:1px solid var(--line)}
 h1{font-size:17px;margin:0 auto 0 0} input,button{background:var(--card);color:var(--fg);border:1px solid var(--line);border-radius:8px;padding:7px 10px;font:inherit}
 button{cursor:pointer} #st{font-size:12px;color:var(--mut)} .wrap{overflow-x:auto;padding:0 18px 30px}
 table{width:100%;border-collapse:collapse;margin-top:12px;min-width:560px} th,td{padding:8px 10px;text-align:right;border-bottom:1px solid var(--line)}
 th{color:var(--mut);font-weight:500;font-size:12px;position:sticky;top:0;background:var(--bg)} td:nth-child(-n+2),th:nth-child(-n+2){text-align:left}
 tr.new{animation:f 1.2s} @keyframes f{from{background:#1b3a25}to{background:transparent}}
 .ok{color:var(--ok)} .bad{color:var(--bad)} .wait{color:var(--wait)} .empty{color:var(--mut);padding:30px;text-align:center}
</style></head><body>
<header><h1>HAKA Screener</h1>
 <input id="f" placeholder="Filter emiten (BBRI)" size="14">
 <button id="snd">Suara: off</button><span id="st">menyambung...</span></header>
<div class="wrap"><table><thead><tr>
 <th>Waktu</th><th>Emiten</th><th>Agg. buy (Rp juta)</th><th>Buy ratio</th><th>Harga</th><th>Konfirmasi</th>
</tr></thead><tbody id="b"></tbody></table><div id="e" class="empty">Belum ada sinyal.</div></div>
<script>
const rows=new Map(), body=document.getElementById('b'), empty=document.getElementById('e');
let sound=false, ctx=null;
document.getElementById('snd').onclick=function(){sound=!sound;this.textContent='Suara: '+(sound?'on':'off');
  if(sound&&!ctx)ctx=new (window.AudioContext||window.webkitAudioContext)();};
function beep(){if(!sound||!ctx)return;const o=ctx.createOscillator(),g=ctx.createGain();o.connect(g);g.connect(ctx.destination);
  o.frequency.value=880;g.gain.value=.08;o.start();o.stop(ctx.currentTime+.15);}
function fmtTime(ts){if(ts<86400){const p=n=>String(n).padStart(2,'0');return p(ts/3600|0)+':'+p(ts%3600/60|0)+':'+p(ts%60);}
  return new Date(ts*1000).toLocaleTimeString('id-ID');}
function cell(tr,txt,cls){const td=document.createElement('td');td.textContent=txt;if(cls)td.className=cls;tr.appendChild(td);return td;}
function render(tr,e){tr.replaceChildren();
  cell(tr,fmtTime(e.ts));cell(tr,e.ticker);
  cell(tr,(e.buy_value/1e6).toLocaleString('id-ID',{maximumFractionDigits:0}));
  cell(tr,(e.buy_ratio*100).toFixed(0)+'%');
  cell(tr,e.price.toLocaleString('id-ID'));
  if(e.confirmed===true)cell(tr,'Terkonfirmasi','ok');
  else if(e.confirmed===false)cell(tr,'Tidak lanjut','bad');
  else cell(tr,'Menunggu...','wait');}
function applyFilter(){const q=document.getElementById('f').value.trim().toUpperCase();
  rows.forEach(tr=>{tr.style.display=(!q||tr.dataset.t.includes(q))?'':'none';});}
document.getElementById('f').oninput=applyFilter;
function handle(e){const key=e.ticker+'|'+e.ts;let tr=rows.get(key);
  if(!tr){tr=document.createElement('tr');tr.dataset.t=e.ticker;tr.className='new';rows.set(key,tr);
    body.insertBefore(tr,body.firstChild);empty.style.display='none';
    if(e.type==='signal')beep();applyFilter();}
  render(tr,e);}
const st=document.getElementById('st');
const es=new EventSource('/events');
es.onopen=()=>st.textContent='live';
es.onerror=()=>st.textContent='terputus, mencoba lagi...';
es.onmessage=m=>handle(JSON.parse(m.data));
</script></body></html>
"""


def main() -> None:
    global store
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--replay")
    ap.add_argument("--speed", type=float, default=1.0)
    ap.add_argument("--db")
    a = ap.parse_args()
    if a.db:
        if a.db.endswith(os.sep) or os.path.isdir(a.db):   # folder -> satu file per hari
            os.makedirs(a.db, exist_ok=True)
            a.db = os.path.join(a.db, date.today().isoformat() + ".db")
        store = Store(a.db)
        print(f"Menyimpan ke {a.db}")

        def autocommit():          # simpan ke disk tiap 5 detik, aman kalau program mati
            while True:
                time.sleep(5)
                with lock:
                    store.commit()
        threading.Thread(target=autocommit, daemon=True).start()
    if a.replay:
        threading.Thread(target=replay_csv, args=(a.replay, a.speed), daemon=True).start()
    srv = ThreadingHTTPServer(("127.0.0.1", a.port), Handler)
    srv.daemon_threads = True
    print(f"Buka http://localhost:{a.port}  (Ctrl+C untuk berhenti)")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        if store:
            store.commit()


if __name__ == "__main__":
    main()
