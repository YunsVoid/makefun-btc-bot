// Trend-rider BTC bot for make.fun "Race a BTC trading bot live for 24 hours"
// (btc-race-24h-20261201-1800). Paper money only: nothing is traded for real.
//
// Strategy (one rule, low turnover — a full-size round trip costs ~26 bps in
// fees, slippage and price impact, so every trade must catch a bigger move):
//   * Warm up on the first 120 one-minute closes (no trading before that).
//   * ENTRY (flat only): the close prints a new high (within 2 bps) of the
//     highest close of the prior 120 bars AND the 12-bar SMA of closes is
//     above the 48-bar SMA (medium-term trend is up). Buy with 100% of cash.
//     The tolerance is deliberately tight: buying a "near high" that fails
//     to break out is buying the top of a fading move, which cost ~$15 on
//     the dev window in testing (a re-entry at $61,227 into the late fade).
//   * EXIT: sell the whole position when the close falls 1.25% below the
//     highest close since entry (trailing stop), or 1.50% below the entry
//     fill price (hard stop). After an exit, wait 60 bars before re-entering.
//   * A fresh 120-bar high is required for every re-entry, so the bot cannot
//     revenge-trade the same chop twice in a row.
//
// Why this shape: on the published dev window the kit's baselines show that
// frequent trading loses (ema-cross: 72 trades, -$107.37; rsi-bollinger:
// 13 trades, -$14.90) while buying the recovery and holding wins
// (buy-and-hold: 1 trade, +$25.26; momentum: 1 trade, +$29.67). This bot
// keeps the same low-turnover shape but adds a trailing stop so a real
// reversal on the unseen race window exits near the top instead of riding
// the whole fall, and a hard stop so a bad entry can lose at most ~1.5%.
//
// Determinism: BigInt arithmetic only. No clock, no environment, no
// randomness, no network, no files. Every decision is a pure function of
// the bars and fills seen so far, so two runs produce identical replies.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const BPS = 10000n;

// --- Tunable parameters (swept offline against the kit's dev window) ---
const HI_N = 120; // breakout lookback, in bars
const FAST_N = 12; // fast SMA length, in bars
const SLOW_N = 48; // slow SMA length, in bars
const TRAIL_BPS = 125n; // trailing stop: bps below the peak close since entry
const STOP_BPS = 150n; // hard stop: bps below the entry fill price
const COOLDOWN_BARS = 60; // bars to wait after an exit before re-entering
const MAX_SLIPPAGE_BPS = 200; // 2%: far above any 1-minute move seen on dev (max 0.52%)

// --- Rolling state (all derived from bars/fills only) ---
const closes: bigint[] = []; // CBBTC closes before the current bar, oldest first
let entryFillPrice = 0n; // raw price of the buy fill that opened the position
let peakClose = 0n; // highest close since entry
let lastExitSeq = -1000000; // seq of the batch whose fills closed the last trade

function sma(n: number): bigint {
  let sum = 0n;
  for (let i = closes.length - n; i < closes.length; i++) sum += closes[i]!;
  return sum / BigInt(n);
}

function maxOf(values: readonly bigint[]): bigint {
  let m = values[0]!;
  for (const v of values) if (v > m) m = v;
  return m;
}

await runBars({
  onBatch(state: BarsState, batch: Batch) {
    if (state.warmingUp) return [];

    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    if (bar === undefined) return []; // no CBBTC bar this minute: nothing to decide

    // Fold this batch's fills into the trade state first.
    for (const fill of batch.fills) {
      if (fill.symbol !== SYMBOL || fill.status !== 'filled') continue;
      if (fill.side === 'buy') {
        entryFillPrice = BigInt(fill.price);
        peakClose = BigInt(bar.c);
      } else {
        // Sell filled: the position is closed; the cooldown starts now.
        entryFillPrice = 0n;
        peakClose = 0n;
        lastExitSeq = state.seq;
      }
    }

    const close = BigInt(bar.c);
    const pos = state.positions.get(SYMBOL);
    const heldQty = pos === undefined ? 0n : BigInt(pos.qty);

    let orders: {
      side: 'buy' | 'sell';
      symbol: string;
      notional_quote_units?: bigint;
      qty?: bigint;
      max_slippage_bps: number;
    }[] = [];

    if (heldQty > 0n) {
      // --- In a position: manage the exit ---
      if (close > peakClose) peakClose = close;
      const trailHit = close * BPS <= peakClose * (BPS - TRAIL_BPS);
      const stopHit =
        entryFillPrice > 0n && close * BPS <= entryFillPrice * (BPS - STOP_BPS);
      if (trailHit || stopHit) {
        orders = [
          {
            side: 'sell',
            symbol: SYMBOL,
            qty: heldQty,
            max_slippage_bps: MAX_SLIPPAGE_BPS,
          },
        ];
      }
    } else if (
      closes.length >= HI_N &&
      state.seq - lastExitSeq >= COOLDOWN_BARS &&
      state.cash > 0n
    ) {
      // --- Flat: look for an entry ---
      // closes[] holds every close before this bar, so the 120-bar high is
      // the max of its last HI_N entries and the SMAs end at the prior bar.
      const hi120 = maxOf(closes.slice(-HI_N));
      const fast = sma(FAST_N);
      const slow = sma(SLOW_N);
      // Breakout: a new 120-bar high (within 2 bps of it, or above it).
      const breakout = close * BPS >= hi120 * (BPS - 2n);
      const trendUp = fast > slow;
      if (breakout && trendUp) {
        orders = [
          {
            side: 'buy',
            symbol: SYMBOL,
            notional_quote_units: state.cash,
            max_slippage_bps: MAX_SLIPPAGE_BPS,
          },
        ];
      }
    }

    closes.push(close); // every bar's close joins the history, in position or not
    return orders;
  },
});
