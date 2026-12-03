# Token Radar

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/c/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/chinowcode-ops/token-radar/rank.svg)](https://make.fun/c/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/chinowcode-ops/token-radar/reward.svg)](https://make.fun/c/token-radar-01)

A ranking of the DefiLlama protocols most likely to launch a valuable token next.

## Model — radar-2

Every pre-token protocol in the sealed snapshot is priced at its implied launch value:

```
implied = TVL x category multiple x growth multiplier x maturity multiplier x breadth multiplier
```

- **Category multiple** — the median market-cap / TVL of the live-token protocols in the
  same category (at least 3 of them, otherwise the global median of 0.246x), clamped to
  0.05x–1.50x. A token is priced at what the market already pays for its own kind.
- **Growth multiplier** — `1 + clamp(change_7d, -60, 120) / 100 x 0.5`.
- **Maturity multiplier** — `0.6 + min(age_days, 1095) / 1095 x 0.4`; an unknown age counts
  as 365 days.
- **Breadth multiplier** — `1 + min(chains - 1, 9) x 0.01`.

Wrapped, staked and restaked products, exchanges, bridges, liquid staking and restaking,
and versioned or renamed copies are excluded by the house rule, so the board holds only
protocols that could actually launch a token of their own. Live-token protocols are set
aside in a separate tab for comparison. 198 rows: the 40-protocol watchlist plus every
other rankable pre-token protocol in the snapshot.

The dashboard recomputes every row from the same figures, so the number on screen is the
number in `board.json`, and each protocol carries a concrete farm plan: a fresh wallet,
one category-aware action, a weekly action, a hold period, and a warning to claim only
from the protocol's own published link.

## Run

```sh
node main.ts --input <path to snapshot.json>
```

Node 22 or newer, standard library only. Reads the snapshot, writes `out/board.json`,
`out/data.js`, `out/dashboard/` and `out/dossier.json`. Two runs produce byte-identical
output. No network access: the dashboard renders fully offline.

## Top rows on the terminal

```sh
node main.ts --input <path to snapshot.json> --top 10
```

`--top N` prints the top N rows as a plain-text table after the usual summary
lines: rank, protocol slug, implied launch value, category, and chains. A footer
totals the shown rows and says what share of the whole board they are, so
`--top 10` also shows how top-heavy the ranking is. The flag changes nothing
else — the files written are byte-identical with or without it, and a number
larger than the board just prints the whole board. `--top 0` and non-numbers
are refused before any file is written. Example output (`--top 3`):

```
token radar: top 3 by implied value
rank  protocol              implied value  category       chains
----------------------------------------------------------------
   1  steakhouse-financial   $583,082,314  Risk Curators  Base, Ethereum, Robinhood Chain, Arbitrum, Solana, Monad, Arc, Katana, Polygon, Unichain, Corn
   2  sentora-curator        $529,304,096  Risk Curators  Ethereum, Ink, Solana, Tempo
   3  gauntlet               $347,269,683  Risk Curators  Base, Binance, Ethereum, Arbitrum, Stable, Morph, Solana, Hyperliquid L1, Polygon, Optimism, Unichain, Katana, Arc, Tempo
----------------------------------------------------------------
total  3 rows                $1,459,656,093  34.9% of board
```

## Layout

- `main.ts` — entry point: reads the snapshot, builds the board, writes the outputs.
- `lib/model.ts` — snapshot types and parsing, the ranking model, the house exclusion
  rule, the farm plans.
- `dashboard/` — the static dashboard (`index.html`, `app.js`, `app.css`).
- `screenshots/` — the three dossier screenshots (board, detail, filtered).
- `vendor/makefun-board.ts` — the dossier builder (unchanged from the kit).

Snapshot: DefiLlama protocol index, `as_of 2026-11-14`, 758 protocols, 40 on the watchlist.
License: MIT.

---

<sub>Entered on [make.fun](https://make.fun/?ref=s495m45w&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
