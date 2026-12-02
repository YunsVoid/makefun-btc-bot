# btc-race-24h-20261201-1800 — trend-rider BTC bot

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/YunsVoid/makefun-btc-bot/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/YunsVoid/makefun-btc-bot/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

A BTC trading bot for the [make.fun](https://make.fun) competition
**btc-race-24h-20261201-1800** — "Race a BTC trading bot live for 24 hours".
It trades Coinbase Wrapped BTC (cbBTC) against USDC, minute by minute, on
1,000 USDC of **paper money: nothing is traded for real**.

## Strategy

One rule, low turnover — a full-size round trip costs ~26 bps in fees,
slippage and price impact, so every trade must catch a bigger move:

1. **Warm up** on the first 120 one-minute closes (no trading before that).
2. **Entry** (flat only): the close prints a new 120-bar high (within 2 bps)
   AND the 12-bar SMA of closes is above the 48-bar SMA (medium-term trend
   is up). Buy with 100% of cash.
3. **Exit**: sell everything when the close falls 1.25% below the highest
   close since entry (trailing stop), or 1.50% below the entry fill price
   (hard stop). After an exit, wait 60 bars before re-entering; a fresh
   120-bar high is required for every re-entry.

## Why this shape

On the published dev window the kit's baselines show frequent trading loses
(ema-cross: 72 trades, -$107.37; rsi-bollinger: 13 trades, -$14.90) while
buying the recovery and holding wins (buy-and-hold: 1 trade, +$25.26;
momentum: 1 trade, +$29.67). This bot keeps the low-turnover shape but adds
a trailing stop so a real reversal on the unseen race window exits near the
top instead of riding the whole fall, and a hard stop so a bad entry can
lose at most ~1.5%.

## Verified results (kit `grade-local`, `--driver process`)

| Metric | Value |
|---|---|
| Net PnL (dev window) | **+$34.282045** on $1,000 paper (+3.43%) |
| Trades | 1 round trip (buy seq 182 @ ~$58,477 fill, sell seq 1184 @ ~$60,530 fill) |
| Max drawdown | 1.46% (limit 25%) |
| Fees paid | $0.81 |
| Net PnL at 2x fees | +$33.46 (still strongly positive) |
| Rejected orders | 0 |
| Determinism | Two independent `grade-local` runs give the identical `result_sha256` `c394b0e8da998d61183af35dcc4a628cdadddd7e6d5df71920eb6974b43d40a0` |

Dev gate is net PnL > $0 — this clears it with a ~$34 margin, and beats
every house baseline on the same window.

## Files

- `main.ts` — the bot. Node 22, standard library only, speaks
  `agent-fun/bars-replay/v1` through the kit's SDK shim in `vendor/`.
- `vendor/makefun-bars.ts` — byte-for-byte copy of the kit's SDK shim
  (sha256 `9677370b0ab7e759c486a929afc95a11fb0fb32c7ec37053d3ebabd426aec5c8`).
- `LICENSE` — MIT.

## Run it

```sh
node /bot/main.ts   # speaks agent-fun/bars-replay/v1 on stdin/stdout
```

Grade it yourself (from inside the unpacked kit):

```sh
node cli/makefun.mjs grade-local --kit <kit> --bot <this repo> --driver process
```

Deterministic: BigInt arithmetic only, no clock, no environment, no
randomness, no network, no files. Two runs on the same data produce
byte-identical replies.
