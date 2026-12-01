# Dip-Guard — a cbBTC bot for the make.fun BTC 24h race

[![btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/upinhuy/btc-race-24h-20261201-1800/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/upinhuy/btc-race-24h-20261201-1800/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)

A long-biased cbBTC/USDC trading bot for the make.fun bounty
[btc-race-24h-20261201-1800](https://make.fun/bounty/btc-race-24h-20261201-1800)
("Race a BTC trading bot live for 24 hours", $100). It trades 1-minute
on-chain bars of Coinbase Wrapped BTC against USDC with $1,000 of paper
money, long only, no leverage.

## Strategy

1. **Long by default.** The bot buys with all its cash on the first
   tradable bar. On this pool a full-size round trip costs about 40 bps
   (4 bps fee + 2 bps slippage + ~14 bps of price impact each way at the
   dev-window depths), so fast trend-following whipsaws itself to death:
   in backtests on the kit's dev window an EMA-crossover bot made only
   +$6 and lost money on every zero-drift bootstrap window, while
   buy-and-hold made +$25.26. The edge in a 24-hour race is being long,
   not trading often.
2. **Crash guard.** While holding it tracks the peak close since entry
   and exits everything when the close prints a new 240-bar (4-hour) low
   while sitting at least 1.25% below that peak. That caps the loss on a
   falling window instead of riding it to the bottom.
3. **Re-enter on strength only.** After an exit it buys again only when
   the close prints a new 120-bar (2-hour) high, so it does not buy every
   dead-cat bounce.

Parameters are an interior point of a neighbourhood that is flat and good
across perturbations (dev PnL +$25 to +$30, reversed-window PnL -$27 to
-$30, zero-drift bootstrap mean about +$2.5 with the best 10th percentile
of the candidates tested), not the single best point on the dev window.

## Local grade (dev window)

```
node /tmp/kit/btc-race-24h-20261201-1800-kit/cli/makefun.mjs grade-local \
  --kit /tmp/kit/btc-race-24h-20261201-1800-kit \
  --bot . --driver process --worktree
```

## Files

- `main.ts` — the bot (Node 22, erasable TypeScript, stdlib only via the
  vendored SDK shim). Pure function of the bars seen so far: no clock, no
  randomness, no network, no files outside the repo.
- `vendor/makefun-bars.ts` — the kit's `agent-fun/bars-replay/v1` SDK shim,
  copied byte for byte.
- `.makefun/owner.json` — claim file naming the account wallet.

## Referral

Play make.fun with my referral link: https://make.fun/r/hv9zk8y5
