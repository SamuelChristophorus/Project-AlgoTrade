# Project AlgoTrade — HAKA

Sistem deteksi *aggressive buy* (HAKA) dari data running trade BEI, plus paper trading di browser.
Tanpa dependensi eksternal: Python standard library (3.10+) dan JavaScript murni.

## Struktur

| File | Fungsi |
|---|---|
| `haka_engine.py` | Engine sinyal HAKA (Step 1–6), model `Trade`/`Signal`, `Store` SQLite, helper parsing |
| `haka_server.py` | Server HTTP + dashboard live (SSE) di `http://localhost:8000` |
| `haka_backtest.py` | Backtest sinyal dari file `.db`/`.csv`, satu atau banyak hari |
| `haka_import.py` | Gabungkan `rekaman_*.csv` hasil recorder menjadi `data/TANGGAL.db` + `.csv` |
| `browser/haka_recorder.js` | Perekam running trade (tempel di Console halaman Stockbit) |
| `browser/haka_live.js` | Paper trading penuh di dalam halaman (running trade + orderbook) |
| `data/` | Rekaman harian (`TANGGAL.db`, `TANGGAL.csv`) |

## Alur kerja harian

```text
browser/haka_recorder.js  ──hakaDownload()──▶  rekaman_*.csv
        │                                          │
        │ hakaLive() (opsional)                    ▼
        ▼                                  python haka_import.py
python haka_server.py --db data/                   │
   (dashboard live)                                ▼
                                          data/TANGGAL.db / .csv
                                                   │
                                                   ▼
                                    python haka_backtest.py data/*.db
```

## Perintah

```powershell
python haka_engine.py selftest                       # cek engine
python haka_import.py "$HOME\Downloads\rekaman_*.csv" --date 2026-11-09
python haka_backtest.py data\2026-11-09.db
python haka_backtest.py "data\*.db" --out sinyal.csv
python haka_server.py --db data\                     # dashboard live + simpan harian
python haka_server.py --replay data\2026-11-09.csv --speed 60
```

## Format data

CSV: `ts,ticker,price,lot,side,board[,buyer,seller]`

- `ts`: `HH:MM:SS` atau epoch detik
- `side`: `B` / `S` / kosong (kosong = tick rule, aproksimasi)
- `board`: `RG` / `TN` / `NG` (hanya `RG` yang diproses)

> Paper trading saja. Tidak ada order sungguhan.
