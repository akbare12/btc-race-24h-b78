# Vol-Scaled True-Anchor Washout Sniper V66 — BTC race 24h (btc-race-24h-20261130-0200)

Bot trading BTC untuk race 24 jam make.fun: sniper washout dengan arming latch berbasis anchor
sejati dan staged entry satu chunk per bar.

## Arsitektur 5-Layer

- **L1 — Vol-scaled dip:** `vol60 = RMS(120 abs return) × sqrt(60)`; `dyn_dip = max(130 bps, 3.6 × vol60)`;
  `drop_hi = (1 − close / max_close_480) × 10000`.
- **L2 — True-anchor latch arming:** `anchor = min(open0, SMA360)`; armed saat `drop_hi ≥ dyn_dip`
  dan `close ≤ anchor × (1 − 65/10000)`. Sekali armed, setup tetap hidup dan trough terus
  melacak low baru sampai trigger kena; latch baru di-reset saat sell fill. Tanpa
  disarm-on-recovery.
- **L3 — Trough + rebound trigger:** beli hanya jika `i − trough_bar ≥ 8`, rebound `≥ +20 bps`,
  `r5 > 0`, `r30 ≥ −40 bps`. Entry bar 60–1350, maks 2 tembakan, cooldown 120 bar.
- **L4 — Staged entry & exit:** 3 stage, chunk **$297/bar**, satu chunk per bar (dihitung dari
  fill, retry dalam jendela 10 bar kalau reject), buy `max_slippage_bps=30`. Fill stage
  di-match pakai `client_id` eksplisit (`c<bar>s<stage>`), bukan `decided_bar` — `decided_bar`
  harness tidak selalu sama dengan indeks scored saat ada warm-up bars. Chunk $297/bar unik
  untuk akun ini (tidak dipakai varian lain). Exit: hard stop
  `gain ≤ −130 bps` (SL disimpan positif), take-profit `≥ +225 bps`, trailing aktif setelah
  `peak_gain ≥ +130 bps` (keluar jika turun `≥ 80 bps` dari `pos_peak`). Saat holding, cek exit
  dulu; kalau tidak exit, logika staged entry tetap jalan.
- **L5 — Guardrail:** bar 1436, `trades == 0`, cash `≥ $2` → micro-buy `$1.50`.

## Parameter

k_vol 3.6, anchor offset −65 bps, TP +225, SL −130, stages 3, chunk $297/bar, trough 8,
rebound +20, trailing +130/80, cooldown 120, window 60–1350.

## Menjalankan

Bot ini berjalan di harness `agent-fun/bars-replay/v1` (lihat `vendor/makefun-bars.ts`).
Start $1000, long only, fee 4 bps, slippage 2 bps.
