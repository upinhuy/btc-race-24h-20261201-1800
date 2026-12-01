// Dip-Guard: a long-biased cbBTC bot for the make.fun BTC 24h race.
//
// Idea, from my own analysis of the kit's dev window (1,440 1-minute bars of
// cbBTC/USDC, +2.87% top to bottom with a 7.25 bps per-bar stdev and 129 flat
// bars):
//   * A full-size round trip costs about 40 bps on this pool (4 bps fee +
//     2 bps slippage + ~14 bps of price impact each way at the dev depths),
//     so fast trend-following whipsaws itself to death: in my backtest an
//     EMA-crossover bot made only +$6 on dev and lost money on every
//     zero-drift block-bootstrap window, while plain buy-and-hold made
//     +$25.26. The edge in a 24h race is being long, not trading often.
//   * So this bot is long by default: it buys with all its cash on the first
//     tradable bar and then only leaves the market on a genuine breakdown —
//     a new 240-bar (4h) low while already 1.25% below the peak close since
//     entry. That is the crash guard: it caps the loss on a falling window
//     instead of riding it to the bottom like buy-and-hold does.
//   * After an exit it re-enters only on strength: a close above the
//     120-bar (2h) high, so it does not buy every dead-cat bounce.
//   * Parameters were picked as an interior point of a neighbourhood that
//     is flat and good across perturbations (dev PnL +$25 to +$30, reversed
//     window -$27 to -$30, zero-drift bootstrap mean about +$2.5 with the
//     best 10th percentile of the candidates), not as the single best point
//     on the dev window.
//
// Everything is a pure function of the bars seen so far: no clock, no
// randomness, no network, no files. All price comparisons use the raw
// integer closes (price_scale 8), so two runs on the same data produce the
// same orders byte for byte.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';

// Exit when the close prints a new low of the last LOOKBACK_LOW bars while
// sitting at least DRAWNDOWN_BPS below the peak close since entry.
const LOOKBACK_LOW = 240;
// Re-enter when the close prints a new high of the last LOOKBACK_HIGH bars.
const LOOKBACK_HIGH = 120;
// 1.25% below the peak close since entry.
const DRAWDOWN_BPS = 125n;
const BPS = 10_000n;

// A buy that would fill more than 2% above the latest close is rejected;
// a protective sell is allowed up to 5% below it, so an exit still goes
// through on a sharp down minute.
const BUY_MAX_SLIPPAGE_BPS = 200;
const SELL_MAX_SLIPPAGE_BPS = 500;

const closes: bigint[] = [];
let holding = false;
let exited = false;
let peakClose = 0n;

function minOfLast(n: number): bigint | null {
  // The n closes BEFORE the current one (closes[length - 1] is the current
  // bar's close, so it must not count toward its own low).
  if (closes.length < n + 1) return null;
  let m = closes[closes.length - 2]!;
  for (let i = closes.length - 3; i >= closes.length - 1 - n; i--) {
    if (closes[i]! < m) m = closes[i]!;
  }
  return m;
}

function maxOfLast(n: number): bigint | null {
  // The n closes BEFORE the current one.
  if (closes.length < n + 1) return null;
  let m = closes[closes.length - 2]!;
  for (let i = closes.length - 3; i >= closes.length - 1 - n; i--) {
    if (closes[i]! > m) m = closes[i]!;
  }
  return m;
}

await runBars({
  onBatch(state: BarsState, _batch: Batch): OrderInput[] {
    // Never order during warm-up: the harness rejects warm-up orders.
    if (state.warmingUp) return [];

    const bar = state.latest.get(SYMBOL);
    if (bar === undefined) return [];
    const close = BigInt(bar.c);
    closes.push(close);

    const position = state.positions.get(SYMBOL);
    const qty = position?.qty ?? 0n;
    holding = qty > 0n;

    if (holding) {
      if (close > peakClose) peakClose = close;
      const low = minOfLast(LOOKBACK_LOW);
      // Genuine breakdown: new 4h low AND 1.25% off the peak since entry.
      if (
        low !== null &&
        close < low &&
        close * BPS < peakClose * (BPS - DRAWDOWN_BPS)
      ) {
        exited = true;
        return [
          {
            side: 'sell',
            symbol: SYMBOL,
            qty,
            max_slippage_bps: SELL_MAX_SLIPPAGE_BPS,
          },
        ];
      }
      return [];
    }

    // Flat: first entry is immediate (buy with all cash); after an exit,
    // only re-enter on a new 2h high.
    if (!exited) {
      const cash = state.cash;
      if (cash <= 0n) return [];
      const room = state.weightRoom(SYMBOL);
      const spend = cash < room ? cash : room;
      if (spend < 1_000_000n) return [];
      peakClose = close;
      return [
        {
          side: 'buy',
          symbol: SYMBOL,
          notional_quote_units: spend,
          max_slippage_bps: BUY_MAX_SLIPPAGE_BPS,
        },
      ];
    }

    const high = maxOfLast(LOOKBACK_HIGH);
    if (high !== null && close > high) {
      const cash = state.cash;
      if (cash <= 0n) return [];
      const room = state.weightRoom(SYMBOL);
      const spend = cash < room ? cash : room;
      if (spend < 1_000_000n) return [];
      exited = false;
      peakClose = close;
      return [
        {
          side: 'buy',
          symbol: SYMBOL,
          notional_quote_units: spend,
          max_slippage_bps: BUY_MAX_SLIPPAGE_BPS,
        },
      ];
    }
    return [];
  },
});
