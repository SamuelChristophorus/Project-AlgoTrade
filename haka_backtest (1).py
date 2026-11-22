"""
Backtest sinyal HAKA dari rekaman running trade, satu atau banyak hari.

    python3 haka_backtest.py data/2026-11-09.db
    python3 haka_backtest.py data/*.db --fee-buy 0 --fee-sell 0
    python3 haka_backtest.py trades.csv --out sinyal.csv

Input: file .db (hasil haka_server.py --db data/) atau .csv (ts,ticker,price,lot,side,board).
Tiap hari diputar ulang terpisah dari nol, lalu hasilnya digabung.

Cara hitung return (anti look-ahead):
  - Sinyal baru "diketahui" setelah detiknya ditutup (ts + grace).
  - Entry = harga transaksi RG pertama pada/setelah (waktu diketahui + delay).
  - Grup "terkonfirmasi": entry baru setelah window konfirmasi selesai.
  - Exit = harga transaksi RG terakhir pada/sebelum (entry + horizon).
  - Sinyal yang horizon-nya melewati akhir sesi (tutup/istirahat) dibuang.
  - Return bersih = setelah fee beli, fee jual, dan slippage per sisi.
"""
from __future__ import annotations

import argparse
import bisect
import csv
import math
import os
import sqlite3
import statistics
from collections import Counter, defaultdict

from haka_engine import Config, HakaEngine, Trade, _parse_ts


# ----------------------------------------------------------------- loading
def load_csv(path: str) -> list[Trade]:
    out = []
    with open(path, newline="") as f:
        for r in csv.DictReader(f):
            out.append(Trade(
                _parse_ts(r["ts"]), r["ticker"].upper(), float(r["price"]), int(r["lot"]),
                r.get("buyer") or "", r.get("seller") or "",
                r.get("side") or None, r.get("board") or "RG"))
    return out


def load_db(path: str) -> list[Trade]:
    con = sqlite3.connect(path)
    rows = con.execute(
        "SELECT ts,ticker,price,lot,buyer,seller,side,board FROM trades ORDER BY rowid").fetchall()
    con.close()
    return [Trade(r[0], r[1], r[2], r[3], r[4] or "", r[5] or "", r[6] or None, r[7] or "RG")
            for r in rows]


def load_any(path: str) -> list[Trade]:
    t = load_db(path) if path.endswith(".db") else load_csv(path)
    t.sort(key=lambda x: x.ts)  # sort stabil: urutan dalam detik yang sama dipertahankan
    return t


def hms(s: int) -> str:
    return f"{s // 3600:02d}:{s % 3600 // 60:02d}:{s % 60:02d}"


# ----------------------------------------------------------------- engine
def run_engine(trades: list[Trade], cfg: Config) -> list[dict]:
    eng, sigs = HakaEngine(cfg), {}

    def handle(events):
        for e in events:
            k = (e["ticker"], e["ts"])
            if e["type"] == "signal":
                sigs[k] = {**e, "confirmed": None}
            elif k in sigs:
                sigs[k]["confirmed"] = e["confirmed"]

    for t in trades:
        handle(eng.on_trade(t))
    handle(eng.flush())
    return sorted(sigs.values(), key=lambda s: s["ts"])


class Market:
    """Seri harga RG per emiten + deteksi batas sesi (gap antar transaksi pasar)."""

    def __init__(self, trades: list[Trade], session_gap: int = 900) -> None:
        self.ts: dict[str, list[int]] = defaultdict(list)
        self.px: dict[str, list[float]] = defaultdict(list)
        all_ts = []
        for t in trades:
            if t.board == "RG":
                self.ts[t.ticker].append(t.ts)
                self.px[t.ticker].append(t.price)
                all_ts.append(t.ts)
        self.starts, self.ends = [], []
        for i, x in enumerate(all_ts):
            if i == 0 or x - all_ts[i - 1] > session_gap:
                self.starts.append(x)
                if i:
                    self.ends.append(all_ts[i - 1])
        if all_ts:
            self.ends.append(all_ts[-1])

    def session_end(self, ts: int) -> int | None:
        i = bisect.bisect_right(self.starts, ts) - 1
        return self.ends[i] if i >= 0 else None

    def first_at_or_after(self, tk: str, ts: int, max_wait: int):
        i = bisect.bisect_left(self.ts[tk], ts)
        if i < len(self.ts[tk]) and self.ts[tk][i] - ts <= max_wait:
            return self.ts[tk][i], self.px[tk][i]
        return None

    def last_at_or_before(self, tk: str, ts: int):
        i = bisect.bisect_right(self.ts[tk], ts) - 1
        return (self.ts[tk][i], self.px[tk][i]) if i >= 0 else None


# ----------------------------------------------------------------- kualitas data
def quality(trades: list[Trade], gap_warn: int = 120) -> dict:
    rg = [t for t in trades if t.board == "RG"]
    gaps = []
    for a, b in zip(rg, rg[1:]):
        if b.ts - a.ts > gap_warn:
            gaps.append((b.ts - a.ts, a.ts, b.ts))
    gaps.sort(reverse=True)
    last, agree, total = {}, 0, 0
    for t in rg:                                   # Action vs arah harga (tick rule)
        p = last.get(t.ticker)
        last[t.ticker] = t.price
        if p is None or t.price == p or t.side not in ("B", "S"):
            continue
        total += 1
        agree += (t.side == "B") == (t.price > p)
    return {"n": len(rg), "first": rg[0].ts if rg else 0, "last": rg[-1].ts if rg else 0,
            "gaps": gaps[:3], "agree": (agree / total) if total else None, "agree_n": total}


# ----------------------------------------------------------------- return
def net_return(entry: float, exit_: float, a) -> float:
    buy = entry * (1 + a.fee_buy + a.slip)
    sell = exit_ * (1 - a.fee_sell - a.slip)
    return sell / buy - 1


def evaluate(sig: dict, mkt: Market, cfg: Config, a, confirmed_mode: bool) -> dict[int, float]:
    base = sig["ts"] + (cfg.confirm_secs if confirmed_mode else 0) + cfg.grace_secs
    entry_ts = base + a.delay
    send = mkt.session_end(sig["ts"])
    fill = mkt.first_at_or_after(sig["ticker"], entry_ts, a.max_wait)
    res: dict[int, float] = {}
    if fill is None or send is None:
        return res
    for h in a.horizons:
        exit_ts = entry_ts + h
        if exit_ts > send:
            continue
        last = mkt.last_at_or_before(sig["ticker"], exit_ts)
        if last is None or last[0] < fill[0]:
            continue
        res[h] = net_return(fill[1], last[1], a)
    return res


def cooldown_filter(sigs: list[dict], secs: int) -> list[dict]:
    last: dict[str, int] = {}
    out = []
    for s in sigs:
        if s["ticker"] in last and s["ts"] - last[s["ticker"]] < secs:
            continue
        last[s["ticker"]] = s["ts"]
        out.append(s)
    return out


def stats(rets: list[float]) -> dict:
    n = len(rets)
    if n == 0:
        return {"n": 0}
    wins = [r for r in rets if r > 0]
    losses = [r for r in rets if r <= 0]
    mean = statistics.fmean(rets)
    ci = 1.96 * statistics.stdev(rets) / math.sqrt(n) if n > 1 else float("nan")
    return {
        "n": n, "win": len(wins) / n, "mean": mean, "median": statistics.median(rets),
        "avg_win": statistics.fmean(wins) if wins else 0.0,
        "avg_loss": statistics.fmean(losses) if losses else 0.0, "ci": ci, "worst": min(rets),
    }


def report(title: str, sigs: list[dict], per_h: dict[int, list[float]], horizons) -> None:
    print(f"\n=== {title}: {len(sigs)} sinyal ===")
    if not sigs:
        return
    top = Counter(s["ticker"] for s in sigs).most_common(3)
    print("Emiten teratas: " + ", ".join(f"{t} ({c})" for t, c in top))
    print(f"{'horizon':>8} {'n':>5} {'winrate':>8} {'E[ret]':>8} {'+-95%CI':>8} {'median':>8} {'avg win':>8} {'avg loss':>9} {'worst':>8}")
    for h in horizons:
        s = stats(per_h[h])
        if s["n"] == 0:
            print(f"{h // 60:>6}m  {'tidak ada data':>10}")
            continue
        print(f"{h // 60:>6}m {s['n']:>5} {s['win']:>8.1%} {s['mean']:>8.2%} {s['ci']:>8.2%} "
              f"{s['median']:>8.2%} {s['avg_win']:>8.2%} {s['avg_loss']:>9.2%} {s['worst']:>8.2%}")


# ----------------------------------------------------------------- main
def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("inputs", nargs="+", help="file .db atau .csv, satu per hari")
    p.add_argument("--delay", type=int, default=3, help="detik antara sinyal diketahui dan order terisi")
    p.add_argument("--max-wait", type=int, default=30, help="batas tunggu transaksi untuk fill (detik)")
    p.add_argument("--cooldown", type=int, default=300, help="detik jeda antar sinyal per emiten")
    p.add_argument("--horizons", default="60,300,900", help="detik, dipisah koma")
    p.add_argument("--fee-buy", type=float, default=0.0015, help="ASUMSI, cek fee akun lo")
    p.add_argument("--fee-sell", type=float, default=0.0025, help="ASUMSI, cek fee akun lo")
    p.add_argument("--slip", type=float, default=0.0, help="slippage per sisi (0.001 = 0,1%)")
    p.add_argument("--start", default="09:00:00", help="jam mulai data yang dipakai (HH:MM:SS)")
    p.add_argument("--end", default="15:50:00", help="jam akhir data yang dipakai (HH:MM:SS)")
    p.add_argument("--out", help="simpan detail per sinyal ke CSV")
    a = p.parse_args()
    a.horizons = [int(x) for x in a.horizons.split(",")]

    cfg = Config()
    lo, hi = _parse_ts(a.start), _parse_ts(a.end)
    names = {"all": "SEMUA SINYAL (entry di sinyal awal)",
             "confirmed": "HANYA TERKONFIRMASI (entry setelah window konfirmasi)"}
    pool_sigs = {k: [] for k in names}
    pool_ret = {k: {h: [] for h in a.horizons} for k in names}
    rows, day_lines = [], []

    for path in a.inputs:
        label = os.path.basename(path)
        trades = [t for t in load_any(path) if lo <= t.ts <= hi]
        if not trades:
            print(f"[{label}] tidak ada transaksi di {a.start}-{a.end}, dilewati")
            continue
        q = quality(trades)
        print(f"\n[{label}] {q['n']:,} transaksi RG, {hms(q['first'])} sampai {hms(q['last'])}")
        for dur, g0, g1 in q["gaps"]:
            print(f"   celah data {dur}s: {hms(g0)} -> {hms(g1)}")
        if q["agree"] is not None:
            print(f"   kolom Action cocok dengan arah harga: {q['agree']:.0%} (dari {q['agree_n']:,} perubahan harga)")

        mkt = Market(trades)
        sigs = run_engine(trades, cfg)
        groups = {"all": (cooldown_filter(sigs, a.cooldown), False),
                  "confirmed": (cooldown_filter([s for s in sigs if s["confirmed"] is True], a.cooldown), True)}
        day = {"all": [], "confirmed": []}
        for gname, (g, cm) in groups.items():
            for s in g:
                r = evaluate(s, mkt, cfg, a, cm)
                for h, v in r.items():
                    pool_ret[gname][h].append(v)
                    if h == 300:
                        day[gname].append(v)
                pool_sigs[gname].append(s)
                rows.append({"file": label, "group": gname, "ts": hms(s["ts"]), "ticker": s["ticker"],
                             "buy_value": s["buy_value"], **{f"ret_{h}s": r.get(h, "") for h in a.horizons}})
        d = stats(day["all"])
        day_lines.append(f"{label:<22} sinyal {len(groups['all'][0]):>4} | 5m: n={d['n']:>3} "
                         + (f"win {d['win']:.0%} E[ret] {d['mean']:+.2%}" if d["n"] else "tidak ada data"))

    if len(day_lines) > 1:
        print("\n--- Ringkasan per hari (horizon 5 menit, semua sinyal) ---")
        print("\n".join(day_lines))
    for gname, title in names.items():
        report(title + (f" [{len(day_lines)} hari]" if len(day_lines) > 1 else ""),
               pool_sigs[gname], pool_ret[gname], a.horizons)

    print(f"\nAsumsi: delay {a.delay}s, fee beli {a.fee_buy:.2%}, fee jual {a.fee_sell:.2%}, "
          f"slippage {a.slip:.2%}/sisi, cooldown {a.cooldown}s per emiten.")
    print("Peringatan: sampel kecil dan sedikit hari TIDAK cukup untuk menyimpulkan ada edge.")
    if a.out and rows:
        with open(a.out, "w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=list(rows[0]))
            w.writeheader()
            w.writerows(rows)
        print(f"Detail disimpan ke {a.out}")


if __name__ == "__main__":
    main()
