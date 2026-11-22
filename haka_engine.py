"""
HAKA Signal Engine (Step 3-6), source-agnostic.

Input : stream of Trade records (dari CSV, feed berlisensi, dll.)
Output: event "signal" (alert awal) dan "confirmation" (hasil cek 3-5 detik).

Pakai:
    python haka_engine.py selftest
    python haka_engine.py replay trades.csv [--db data/out.db]

Format CSV: ts,ticker,price,lot,side,board   (kolom buyer/seller boleh ada, diabaikan)
    ts    : epoch detik, atau HH:MM:SS
    side  : B / S / kosong (kosong -> pakai tick rule, APROKSIMASI)
    board : RG / TN / NG (hanya RG yang diproses)
"""
from __future__ import annotations

import csv
import sqlite3
import sys
from collections import defaultdict
from dataclasses import dataclass, asdict

LOT_SIZE = 100  # 1 lot = 100 lembar di BEI


# ----------------------------------------------------------------- config
@dataclass
class Config:
    min_buy_value: float = 100_000_000   # Step 4: aggressive buy >= Rp100 juta
    min_buy_ratio: float = 0.80          # Step 4: buy / (buy + sell) agresif
    confirm_secs: int = 5                # Step 5: rolling window (3-5 detik)
    confirm_min_value: float = 50_000_000  # Step 5: aggressive buy lanjutan minimal
    confirm_min_ratio: float = 0.60      # Step 5: buy ratio di window
    grace_secs: int = 1                  # toleransi data telat sebelum detik ditutup


# ----------------------------------------------------------------- models
@dataclass(frozen=True)
class Trade:
    ts: int
    ticker: str
    price: float
    lot: int
    buyer: str = ""    # tidak dipakai: broker diabaikan
    seller: str = ""   # tidak dipakai: broker diabaikan
    side: str | None = None  # 'B' | 'S' | None
    board: str = "RG"

    @property
    def value(self) -> float:
        return self.price * self.lot * LOT_SIZE


@dataclass
class Signal:
    ts: int
    ticker: str
    buy_value: float
    sell_value: float
    buy_ratio: float
    price: float
    confirmed: bool | None = None  # None = belum dicek


class _Bucket:
    __slots__ = ("buy", "sell", "last_price")

    def __init__(self) -> None:
        self.buy = 0.0
        self.sell = 0.0
        self.last_price = 0.0


# ----------------------------------------------------------------- step 2
class AggressorClassifier:
    """
    Step 2. Kalau sumber data menyediakan side (B/S), pakai itu.
    Kalau tidak, fallback tick rule: harga naik -> B, turun -> S, sama -> ikut
    klasifikasi sebelumnya. Ini APROKSIMASI, bukan klasifikasi berbasis
    best bid/offer. Trade pertama per emiten tidak diklasifikasi.
    """

    def __init__(self) -> None:
        self._last_price: dict[str, float] = {}
        self._last_side: dict[str, str | None] = {}

    def classify(self, t: Trade) -> str | None:
        prev = self._last_price.get(t.ticker)
        self._last_price[t.ticker] = t.price
        if t.side in ("B", "S"):
            self._last_side[t.ticker] = t.side
            return t.side
        if prev is None:
            return None
        if t.price > prev:
            side = "B"
        elif t.price < prev:
            side = "S"
        else:
            side = self._last_side.get(t.ticker)
        self._last_side[t.ticker] = side
        return side


# ----------------------------------------------------------------- engine
class HakaEngine:
    def __init__(self, cfg: Config | None = None) -> None:
        self.cfg = cfg or Config()
        self.classifier = AggressorClassifier()
        self._open: dict[tuple[str, int], _Bucket] = {}
        self._history: dict[str, dict[int, tuple[float, float, float]]] = defaultdict(dict)
        self._pending: list[Signal] = []
        self._seen: set[tuple[str, int]] = set()  # Step 6: dedup
        self._watermark = 0
        self._closed_upto = -1   # detik <= ini sudah ditutup
        self.late_dropped = 0    # jumlah trade telat yang dibuang

    # Step 1 + 2 + 3
    def on_trade(self, t: Trade) -> list[dict]:
        if t.board != "RG":                      # Step 1: hanya pasar reguler
            return []
        if t.ts <= self._closed_upto:            # telat: detiknya sudah ditutup
            self.late_dropped += 1
            return []
        side = self.classifier.classify(t)       # Step 2
        if side is not None:
            b = self._open.setdefault((t.ticker, t.ts), _Bucket())   # Step 3
            b.last_price = t.price
            if side == "B":
                b.buy += t.value
            else:
                b.sell += t.value
        if t.ts > self._watermark:
            self._watermark = t.ts
        return self._advance(self._watermark - self.cfg.grace_secs)

    def flush(self) -> list[dict]:
        """Panggil di akhir stream / akhir sesi untuk menutup semua detik."""
        return self._advance(10**12)

    def _advance(self, upto: int) -> list[dict]:
        events: list[dict] = []
        self._closed_upto = max(self._closed_upto, min(upto, self._watermark))
        ready = sorted(k for k in self._open if k[1] <= upto)
        for key in ready:
            ticker, ts = key
            b = self._open.pop(key)
            self._history[ticker][ts] = (b.buy, b.sell, b.last_price)
            sig = self._check_haka(ticker, ts, b)
            if sig:
                events.append({"type": "signal", **asdict(sig)})
        events.extend(self._check_confirmations(upto))
        self._prune(upto)
        return events

    # Step 4 + Step 6
    def _check_haka(self, ticker: str, ts: int, b: _Bucket) -> Signal | None:
        c = self.cfg
        total = b.buy + b.sell
        if b.buy < c.min_buy_value or total == 0:
            return None
        ratio = b.buy / total
        if ratio < c.min_buy_ratio:
            return None
        key = (ticker, ts)
        if key in self._seen:                    # Step 6: satu sinyal per emiten per detik
            return None
        self._seen.add(key)
        sig = Signal(ts, ticker, b.buy, b.sell, ratio, b.last_price)
        self._pending.append(sig)
        return sig

    # Step 5: indikator tambahan, tidak menggantikan sinyal awal
    def _check_confirmations(self, upto: int) -> list[dict]:
        c = self.cfg
        out, still = [], []
        for sig in self._pending:
            if sig.ts + c.confirm_secs > upto:
                still.append(sig)
                continue
            hist = self._history[sig.ticker]
            window = [hist[s] for s in range(sig.ts + 1, sig.ts + c.confirm_secs + 1) if s in hist]
            buy = sum(w[0] for w in window)
            sell = sum(w[1] for w in window)
            last_px = window[-1][2] if window else sig.price
            ratio = buy / (buy + sell) if (buy + sell) else 0.0
            sig.confirmed = (
                buy >= c.confirm_min_value
                and ratio >= c.confirm_min_ratio
                and last_px >= sig.price
            )
            out.append({"type": "confirmation", **asdict(sig),
                        "window_buy": buy, "window_sell": sell, "window_ratio": ratio})
        self._pending = still
        return out

    def _prune(self, upto: int) -> None:
        keep_from = upto - (self.cfg.confirm_secs + 10)
        for hist in self._history.values():
            for s in [s for s in hist if s < keep_from]:
                del hist[s]
        self._seen = {k for k in self._seen if k[1] >= keep_from}


# ----------------------------------------------------------------- storage
class Store:
    """Simpan record mentah dan sinyal ke SQLite, untuk backtest nanti."""

    def __init__(self, path: str) -> None:
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS trades(
                ts INT, ticker TEXT, price REAL, lot INT,
                buyer TEXT, seller TEXT, side TEXT, board TEXT);
            CREATE TABLE IF NOT EXISTS events(
                type TEXT, ts INT, ticker TEXT, buy_value REAL,
                sell_value REAL, buy_ratio REAL, price REAL, confirmed INT);
        """)
        self._buf: list[tuple] = []

    def log_trade(self, t: Trade) -> None:
        self._buf.append((t.ts, t.ticker, t.price, t.lot, t.buyer, t.seller, t.side, t.board))
        if len(self._buf) >= 500:
            self.commit()

    def log_event(self, e: dict) -> None:
        conf = None if e["confirmed"] is None else int(e["confirmed"])
        self.db.execute("INSERT INTO events VALUES(?,?,?,?,?,?,?,?)", (
            e["type"], e["ts"], e["ticker"], e["buy_value"],
            e["sell_value"], e["buy_ratio"], e["price"], conf))

    def commit(self) -> None:
        if self._buf:
            self.db.executemany("INSERT INTO trades VALUES(?,?,?,?,?,?,?,?)", self._buf)
            self._buf.clear()
        self.db.commit()

    def close(self) -> None:
        self.commit()
        self.db.close()


# ----------------------------------------------------------------- helpers (dipakai semua modul)
def parse_ts(s: str) -> int:
    """'HH:MM:SS' -> detik sejak tengah malam; angka -> epoch detik."""
    s = str(s).strip()
    if ":" in s:
        h, m, sec = (int(x) for x in s.split(":"))
        return h * 3600 + m * 60 + sec
    return int(float(s))


_parse_ts = parse_ts  # nama lama, tetap ada supaya skrip lama tidak rusak


def fmt_hms(sec: int) -> str:
    """Detik sejak tengah malam -> 'HH:MM:SS'."""
    return f"{sec // 3600:02d}:{sec % 3600 // 60:02d}:{sec % 60:02d}"


def trade_from_row(r: dict) -> Trade:
    """Satu baris CSV / JSON (ts,ticker,price,lot,side,board[,buyer,seller]) -> Trade."""
    return Trade(
        ts=parse_ts(r["ts"]),
        ticker=str(r["ticker"]).strip().upper(),
        price=float(r["price"]),
        lot=int(float(r["lot"])),
        buyer=str(r.get("buyer") or ""),
        seller=str(r.get("seller") or ""),
        side=(r.get("side") or None),
        board=(r.get("board") or "RG"),
    )


# ----------------------------------------------------------------- cli
def replay(path: str, db: str | None = None) -> None:
    eng, store = HakaEngine(), (Store(db) if db else None)

    def handle(events: list[dict]) -> None:
        for e in events:
            if store:
                store.log_event(e)
            tag = "HAKA " if e["type"] == "signal" else f"CONF={e['confirmed']}"
            print(f"[{e['ts']}] {tag} {e['ticker']} "
                  f"buy=Rp{e['buy_value']/1e6:,.0f}jt ratio={e['buy_ratio']:.0%} "
                  f"px={e['price']:,.0f}")

    with open(path, newline="", encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            t = trade_from_row(r)
            if store:
                store.log_trade(t)
            handle(eng.on_trade(t))
    handle(eng.flush())
    if store:
        store.close()


def _selftest() -> None:
    def tr(ts, tk, px, lot, buyer, seller, side, board="RG"):
        return Trade(ts, tk, px, lot, buyer, seller, side, board)

    eng, ev = HakaEngine(), []
    feed = [
        # BBRI detik 100: 150jt buy, 10jt sell -> sinyal
        tr(100, "BBRI", 5000, 100, "YP", "CC", "B"),   # 50jt
        tr(100, "BBRI", 5000, 100, "AA", "CC", "B"),   # 50jt (broker beda: tidak masalah)
        tr(100, "BBRI", 5000, 100, "PD", "CC", "B"),   # 50jt
        tr(100, "BBRI", 5000, 20, "AA", "BB", "S"),    # 10jt sell
        tr(100, "BBRI", 5000, 1000, "YP", "CC", "B", board="NG"),  # diabaikan (Step 1)
        # BBRI lanjutan 101-102 -> konfirmasi
        tr(101, "BBRI", 5025, 120, "YP", "CC", "B"),   # ~60jt
        tr(102, "BBRI", 5025, 100, "CC", "KK", "B"),   # ~50jt
        # TLKM: 120jt buy tersebar antar broker -> SEKARANG sinyal (broker tidak dibaca)
        tr(100, "TLKM", 3000, 200, "YP", "CC", "B"),
        tr(100, "TLKM", 3000, 200, "PD", "CC", "B"),
        # GOTO: buy 120jt tapi sell 60jt -> ratio 67% -> tidak sinyal
        tr(100, "GOTO", 1000, 1200, "YP", "CC", "B"),
        tr(100, "GOTO", 1000, 600, "AA", "BB", "S"),
        # tick rule: trade pertama tanpa side tidak dihitung, kedua naik -> B
        tr(100, "ANTM", 1500, 10, "", "", None),
        tr(100, "ANTM", 1520, 5000, "", "", None),     # ~760jt buy via tick rule
        # ADRO: buy 60jt saja -> di bawah Rp100 juta, tidak sinyal
        tr(100, "ADRO", 2000, 300, "", "", "B"),
        tr(110, "BBRI", 5025, 1, "ZZ", "CC", "B"),     # majukan watermark
    ]
    feed.sort(key=lambda x: x.ts)  # stream nyata berurutan waktu
    for t in feed:
        ev += eng.on_trade(t)
    ev += eng.flush()

    sigs = [e for e in ev if e["type"] == "signal"]
    names = sorted(e["ticker"] for e in sigs)
    confs = {e["ticker"]: e["confirmed"] for e in ev if e["type"] == "confirmation"}
    assert names == ["ANTM", "BBRI", "TLKM"], f"sinyal salah: {names}"
    bbri = [e for e in sigs if e["ticker"] == "BBRI"][0]
    assert abs(bbri["buy_value"] - 150e6) < 1, "NG harus terfilter, broker campur harus digabung"
    assert confs["BBRI"] is True, "BBRI harus terkonfirmasi"
    assert confs["ANTM"] is False and confs["TLKM"] is False, "tanpa lanjutan -> tidak terkonfirmasi"
    print("selftest OK")
    for e in ev:
        print(" ", e["type"], e["ticker"], f"{e['buy_value']/1e6:.0f}jt", e["confirmed"])


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "selftest":
        _selftest()
    elif len(sys.argv) >= 3 and sys.argv[1] == "replay":
        db = sys.argv[sys.argv.index("--db") + 1] if "--db" in sys.argv else None
        replay(sys.argv[2], db)
    else:
        print(__doc__)
