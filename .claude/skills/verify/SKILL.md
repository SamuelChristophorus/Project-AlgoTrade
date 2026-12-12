---
name: verify
description: How to run and drive the HAKA paper-trading tools locally to verify a change.
---

# Verify HAKA locally (Windows, Git Bash, Python 3.10; no node installed)

Browser scripts (haka_boot.js, haka_live_v11.js, haka_loader.js, haka_reader.js, haka_recorder.js)
only run inside a logged-in Stockbit Terminal tab: not drivable headless. Verify what reaches them:

- Rules server (what haka_loader.js fetches every 3s):
  `python haka_rules_server.py &` then
  `curl -s -D - -H "Origin: https://terminal.stockbit.com" http://127.0.0.1:8765/haka_live_v11.js`
  Expect 200 + `Access-Control-Allow-Origin` + `Access-Control-Allow-Private-Network`.
  Foreign origin -> no ACAO header; non-.js or `../` -> 404. Stop it by PID afterwards.
- Backtest: `python haka_backtest.py 2026-11-09.db` (this DB has no trades in session hours -> 0 signals; that is expected).
- Edge report: `python haka_edge.py <haka_jurnal_YYYY-MM-DD.json>` (journal exports live outside the repo, in the user's haka/exports folder).
- Engine CLI: `python haka_engine.py selftest`.
- Rule version shipped: `grep -o "VER = '[^']*'" haka_live_v11.js haka_boot.js` (both must match).
