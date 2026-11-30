// Vol-Scaled True-Anchor Washout Sniper V66 — BTC race 24h (btc-race-24h-20261130-0200)
// L1 vol-scaled dip, L2 true-anchor latch arming, L3 trough+rebound trigger, L4 one-chunk-per-bar
// staged entry (fill matched by explicit client_id, never decided_bar), L5 micro-buy guardrail.
import { runBars } from './vendor/makefun-bars.ts';
const MIC = 1000000n, BPS = 10000n, CHUNK = 297n * MIC, MICRO = 1500000n, KV = 3.6, OFF = 65, TP = 225, SL = 130, STAGES = 3, TROUGH_WAIT = 8, REBOUND = 20, TRAIL_ARM = 130, TRAIL_GIVE = 80, COOL = 120, WIN_LO = 60, WIN_HI = 1350, MICRO_BAR = 1436;
let SYM = 'BTC';
const closes: number[] = [], rets: number[] = [];
let open0: number | null = null, armed = false, trough: number | null = null, troughBar = -1, shots = 0, lastTrig = -1000000, posPeak = 0, trades = 0, microDone = false;
let staging: { next: number; trig: number; pend: string | null; pendStage: number; retry: number; since: number } | null = null;
const rms = (a: number[]) => a.length ? Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length) : 0;
const sumN = (a: number[], n: number) => { let s = 0; for (let k = Math.max(0, a.length - n); k < a.length; k++) s += a[k]; return s; };
const meanN = (a: number[], n: number) => { const w = a.slice(-n); return w.length ? w.reduce((s, x) => s + x, 0) / w.length : 0; };
function sendStage(i: number, cash: bigint): any[] {
  if (!staging || staging.next > STAGES) { staging = null; return []; }
  if (staging.pend !== null) return []; // menunggu fill bar sebelumnya
  if (cash < CHUNK) return []; // kas tak cukup untuk satu chunk penuh: jangan kirim order pasti-reject
  if (i - staging.since > 10) { staging = null; return []; } // jendela retry 10 bar habis
  const id = 'c' + i + 's' + staging.next + (staging.retry > 0 ? 'r' + staging.retry : '');
  staging.pend = id; staging.pendStage = staging.next;
  return [{ side: 'buy', symbol: SYM, notional_quote_units: CHUNK, max_slippage_bps: 30, client_id: id }];
}
await runBars({
  onHello(state) { SYM = state.hello.symbols[0]?.symbol ?? 'BTC'; },
  onBatch(state, batch) {
    const i = state.seq - state.warmupBars; // indeks scored (warm-up dihitung mundur)
    const cBig = state.close(SYM);
    if (cBig === null) return [];
    const c = Number(cBig);
    if (closes.length > 0) rets.push((c - closes[closes.length - 1]) / closes[closes.length - 1] * 10000);
    closes.push(c);
    if (open0 === null) open0 = c;
    if (i < 0 || state.warmingUp) return []; // warm-up: bangun histori saja
    for (const f of batch.fills) { // proses fill dulu: match pakai client_id eksplisit
      if (f.status !== 'filled') { if (staging && staging.pend === f.client_id) { staging.pend = null; staging.retry++; } continue; }
      trades++;
      if (f.side === 'sell') { armed = false; trough = null; posPeak = 0; staging = null; continue; }
      if (staging && staging.pend === f.client_id) { staging.pend = null; staging.retry = 0; staging.next = staging.pendStage + 1; staging.since = i; if (staging.next > STAGES) staging = null; }
    }
    const held = state.positions.get(SYM);
    const holding = held !== undefined && held.qty > 0n;
    if (holding && held !== undefined) { // cabang holding: cek exit dulu, lalu fall-through ke staging
      const val = state.value(SYM, held.qty, cBig);
      const gain = held.cost > 0n ? Number((val - held.cost) * BPS / held.cost) : 0; // bps integer
      if (gain > posPeak) posPeak = gain;
      const noPend = staging === null || staging.pend === null;
      if (noPend && (gain <= -SL || gain >= TP || (posPeak >= TRAIL_ARM && gain <= posPeak - TRAIL_GIVE))) {
        return [{ side: 'sell', symbol: SYM, qty: held.qty, max_slippage_bps: 100, client_id: 'x' + i }];
      }
      if (staging !== null) return sendStage(i, state.cash); // JANGAN return [] sebelum staging dicek
      return [];
    }
    if (staging !== null) return sendStage(i, state.cash); // flat tapi stage 1 belum keisi: retry / lanjut
    if (i === MICRO_BAR && trades === 0 && !microDone && state.cash >= 2n * MIC) { // L5 guardrail
      microDone = true;
      return [{ side: 'buy', symbol: SYM, notional_quote_units: MICRO, max_slippage_bps: 30, client_id: 'micro1436' }];
    }
    if (i < WIN_LO || i > WIN_HI || shots >= 2) return [];
    if (!armed) { // L1+L2: arming (latch: sekali armed, hidup sampai trigger / sell fill)
      if (shots > 0 && i - lastTrig < COOL) return [];
      const vol = rms(rets.slice(-120)) * Math.sqrt(60);
      const dyn = Math.max(130, KV * vol);
      const mx = Math.max(...closes.slice(-480));
      const drop = (1 - c / mx) * 10000;
      const anchor = Math.min(open0 ?? c, meanN(closes, 360));
      if (drop >= dyn && c <= anchor * (1 - OFF / 10000)) { armed = true; trough = c; troughBar = i; }
      return [];
    }
    if (trough !== null) { // L3: lacak trough + trigger
      if (c < trough) { trough = c; troughBar = i; }
      const reb = (c - trough) / trough * 10000;
      if (i - troughBar >= TROUGH_WAIT && reb >= REBOUND && sumN(rets, 5) > 0 && sumN(rets, 30) >= -40) {
        shots++; lastTrig = i; armed = false; trough = null;
        staging = { next: 1, trig: i, pend: null, pendStage: 1, retry: 0, since: i };
        return sendStage(i, state.cash);
      }
    }
    return [];
  },
});
