"""
Gabungkan satu atau lebih file rekaman_*.csv (hasil hakaDownload()) menjadi satu file harian.

    python haka_import.py ~/Downloads/rekaman_2026-11-09_*.csv
    python haka_import.py ~/Downloads/rekaman_*.csv --date 2026-11-09

Hasil: data/TANGGAL.db (dipakai haka_backtest.py) dan data/TANGGAL.csv (dipakai
`python haka_server.py --replay data/TANGGAL.csv --speed 60` untuk memutar ulang di dashboard).
Baris di dalam satu detik tetap berurutan sesuai rekaman; antar file diurutkan menurut jam.
"""
from __future__ import annotations

import argparse
import csv
import glob
import os
from datetime import date

from haka_engine import Store, Trade, fmt_hms, trade_from_row


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="+")
    ap.add_argument("--date", default=date.today().isoformat())
    ap.add_argument("--outdir", default="data")
    a = ap.parse_args()

    paths = sorted({p for pat in a.files for p in glob.glob(os.path.expanduser(pat))})
    if not paths:
        raise SystemExit("Tidak ada file yang cocok.")
    trades: list[Trade] = []
    for p in paths:
        n0 = len(trades)
        with open(p, newline="", encoding="utf-8-sig") as f:
            trades.extend(trade_from_row(r) for r in csv.DictReader(f))
        print(f"{os.path.basename(p)}: {len(trades) - n0:,} baris")

    trades.sort(key=lambda t: t.ts)        # sort stabil
    os.makedirs(a.outdir, exist_ok=True)
    db_path = os.path.join(a.outdir, a.date + ".db")
    csv_path = os.path.join(a.outdir, a.date + ".csv")
    if os.path.exists(db_path):
        raise SystemExit(f"{db_path} sudah ada. Hapus dulu atau pakai --date lain, supaya data tidak dobel.")

    store = Store(db_path)
    for t in trades:
        store.log_trade(t)
    store.close()
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["ts", "ticker", "price", "lot", "side", "board"])
        for t in trades:
            w.writerow([fmt_hms(t.ts), t.ticker, t.price, t.lot, t.side or "", t.board])
    print(f"Total {len(trades):,} transaksi -> {db_path} dan {csv_path}")


if __name__ == "__main__":
    main()
