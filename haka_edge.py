#!/usr/bin/env python3
"""Uji edge sinyal HAKA dari jurnal (hakaJournalExport json atau csv).
Pemakaian: python3 haka_edge.py haka_jurnal_YYYY-MM-DD.json [--out laporan.md]
Return bayangan di jurnal = (bid pada horizon / offer saat sinyal - 1) * 100, jadi spread sudah termasuk.
Net = return - fee (0.15% beli + 0.25% jual); net+slip juga dikurangi 1 tick slippage tambahan saat masuk.
Baseline (masuk acak di saham & jam yang sama, tanpa info): harga diasumsikan random walk, jadi
hasil yang diharapkan = -spread saat itu. Edge = return - baseline.
"""
import json, csv, sys, math, random, statistics as st
from collections import defaultdict

FEE = 0.15 + 0.25
H = [60, 300, 900]


def load(path):
    if path.endswith('.json'):
        d = json.load(open(path))
        return d.get('journal', d), d.get('hist', []), d.get('cfg', {})
    rows = []
    for r in csv.DictReader(open(path)):
        for k, v in list(r.items()):
            if v == '':
                r[k] = None
            elif v in ('true', 'false'):
                r[k] = v == 'true'
            else:
                try:
                    r[k] = float(v)
                except (TypeError, ValueError):
                    pass
        rows.append(r)
    return rows, [], {}


def num(x):
    try:
        return None if x is None else float(x)
    except (TypeError, ValueError):
        return None


def tstat(xs):
    n = len(xs)
    if n < 2:
        return None
    sd = st.stdev(xs)
    return st.mean(xs) / (sd / math.sqrt(n)) if sd > 0 else None


def boot_ci(groups, B=2000, seed=1):
    """Bootstrap per hari (blok) supaya sinyal yang berkorelasi di hari yang sama tidak dihitung independen."""
    keys = list(groups)
    if len(keys) < 2:
        return None
    rnd = random.Random(seed)
    ms = []
    for _ in range(B):
        xs = []
        for _ in keys:
            xs += groups[rnd.choice(keys)]
        if xs:
            ms.append(st.mean(xs))
    ms.sort()
    return ms[int(.025 * len(ms))], ms[int(.975 * len(ms))]


def session(s):
    s = num(s)
    if s is None:
        return '?'
    if s < 9 * 3600 + 1800:
        return 'S1 pembukaan (<09:30)'
    if s < 12 * 3600:
        return 'S1 (09:30-12:00)'
    if s < 14 * 3600 + 1800:
        return 'S2 awal (13:30-14:30)'
    return 'S2 akhir (>=14:30)'


MASUK = {'BELI', 'ANTRI', 'ROTASI'}


def summarize(rows, h, sign=1):
    """rows: list dict sudah dedup cluster dan punya r{h}. sign=-1 untuk HAKI (turun = benar)."""
    xs, net, net2, edge, byday = [], [], [], [], defaultdict(list)
    for r in rows:
        v = num(r.get('r%d' % h))
        if v is None:
            continue
        sp, tk = num(r.get('spreadPct')) or 0, num(r.get('tickPct')) or 0
        if sign == 1:
            e = v + sp          # di atas baseline random walk (-spread)
            n_ = v - FEE
            n2 = n_ - tk
        else:
            e = -v              # HAKI: seberapa banyak harga bid turun setelah sinyal
            n_ = n2 = -v
        xs.append(v); edge.append(e); net.append(n_); net2.append(n2); byday[r.get('day')].append(n_)
    if not xs:
        return None
    ci = boot_ci(byday)
    return dict(n=len(xs), hari=len(byday), mean=st.mean(xs), edge=st.mean(edge), t_edge=tstat(edge),
                net=st.mean(net), t_net=tstat(net), win_net=sum(1 for x in net if x > 0) / len(net) * 100,
                med=st.median(xs), ci_net=ci, net2=st.mean(net2))


def fmt(s):
    if not s:
        return '| - | | | | | | | | |'
    f = lambda x, d=2: '-' if x is None else ('%+.*f' % (d, x))
    ci = '-' if not s['ci_net'] else '%+.2f..%+.2f' % s['ci_net']
    return '| %d | %d | %s | %s | %s | %s | %s | %s | %.0f%% | %s |' % (
        s['n'], s['hari'], f(s['mean']), f(s['edge']), f(s['t_edge'], 1), f(s['net']), f(s['t_net'], 1), f(s['net2']), s['win_net'], ci)


HDR = '| grup | n | hari | rata ret % | edge vs acak % | t edge | net % | t net | net+slip 1 tick % | win net | CI95 net (bootstrap per hari) |\n|---|---|---|---|---|---|---|---|---|---|---|'


def main():
    path = sys.argv[1]
    out = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else None
    jr, hist, cfg = load(path)
    L = []
    p = L.append
    p('# Uji edge sinyal HAKA\n')
    p('Sumber: `%s`, %d baris jurnal, %d transaksi paper.\n' % (path.split('/')[-1], len(jr), len(hist)))
    days = sorted({r.get('day') for r in jr if r.get('day')})
    p('Rentang hari: %s s/d %s (%d hari).\n' % (days[0] if days else '-', days[-1] if days else '-', len(days)))
    vers = defaultdict(int)
    for r in jr:
        vers[r.get('ver') or '(tanpa versi)'] += 1
    p('Versi di jurnal: ' + ', '.join('%s=%d' % kv for kv in sorted(vers.items())) + '\n')

    # dedup per cluster (sinyal beruntun saham sama < 60 dtk dihitung sekali)
    seen, ded = set(), []
    for r in jr:
        c = (r.get('kind'), r.get('cluster'))
        if c in seen:
            continue
        seen.add(c); ded.append(r)
    done = [r for r in ded if not r.get('incomplete')]
    p('Setelah digabung per cluster: %d kejadian, %d lengkap (sisanya terpotong tutup pasar/reload).\n' % (len(ded), len(done)))

    def block(title, groups, sign=1):
        for h in H:
            p('\n### %s, horizon %d menit\n' % (title, h // 60))
            p(HDR)
            for g in sorted(groups, key=lambda k: -len(groups[k])):
                p('| %s ' % g + fmt(summarize(groups[g], h, sign)))

    ent = [r for r in done if r.get('kind') in ('ENTRY', 'INDIKASI')]
    g = defaultdict(list)
    for r in ent:
        g['%s:%s' % (r['kind'], 'MASUK' if r.get('decision') in MASUK else r.get('decision'))].append(r)
        g['%s semua' % r['kind']].append(r)
        g['SEMUA sinyal beli'].append(r)
    p('\n## 1. Sinyal beli (ENTRY/INDIKASI) per keputusan\n')
    block('Per keputusan', g)

    for name, keyf in [('versi rule', lambda r: r.get('ver') or '-'), ('sesi', lambda r: session(r.get('s'))),
                       ('hari', lambda r: r.get('day'))]:
        g = defaultdict(list)
        for r in ent:
            g[keyf(r)].append(r)
        p('\n## Semua sinyal beli (ENTRY+INDIKASI) per %s, 5 menit\n' % name)
        for h in (300,):
            p(HDR)
            for k in sorted(g):
                p('| %s ' % k + fmt(summarize(g[k], h)))

    g = defaultdict(list)
    for r in ent:
        g[r.get('t')].append(r)
    p('\n## Semua sinyal beli per saham (5 menit, saham dengan >=5 kejadian)\n')
    p(HDR)
    for k in sorted(g, key=lambda k: -len(g[k])):
        if len(g[k]) >= 5:
            p('| %s ' % k + fmt(summarize(g[k], 300)))

    haki = [r for r in done if r.get('kind') == 'HAKI']
    g = defaultdict(list)
    for r in haki:
        g[r.get('decision')].append(r)
        g['HAKI semua'].append(r)
    p('\n## 2. Sinyal jual (HAKI). Angka positif = bid TURUN setelah sinyal (jual tepat)\n')
    block('HAKI per keputusan', g, sign=-1)

    if hist:
        rets = [h['ret'] for h in hist if h.get('ret') is not None]
        byv = defaultdict(list)
        for h in hist:
            byv[h.get('ver') or '-'].append(h['ret'])
        p('\n## 3. Transaksi paper (hist)\n')
        p('n=%d, rata %.2f%%, median %.2f%%, win %.0f%%, t=%s\n' % (len(rets), st.mean(rets), st.median(rets),
          sum(1 for x in rets if x > 0) / len(rets) * 100, '%.1f' % tstat(rets) if tstat(rets) else '-'))
        for k in sorted(byv):
            xs = byv[k]
            p('- %s: n=%d rata %.2f%% win %.0f%%' % (k, len(xs), st.mean(xs), sum(1 for x in xs if x > 0) / len(xs) * 100))
    txt = '\n'.join(L)
    if out:
        open(out, 'w').write(txt)
    print(txt)


if __name__ == '__main__':
    main()
