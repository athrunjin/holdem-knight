# 0065. No insurance payout a smallest chip over its ceiling

- Status: Accepted
- Date: 2026-12-17

## Context

With rounding ([ADR 0037](0037-insurance-prices-rounded-to-the-smallest-chip.md)), the most premium on sale was the ceiling over the odds, rounded to the smallest chip by the rule, and its payout was that premium times the odds. The ceiling is the pot share, or for tie cards what a tie costs the buyer ([ADR 0033](0033-tie-cards-sold-as-their-own-cover.md)). ADR 0037 took it that 满池 could then pay "a little more" than the ceiling.

It was more than a little. Whatever rounding adds to the premium, the odds multiply: up to half a smallest chip times the odds when rounding to the nearest, and up to a whole one when rounding up. On the 1 pays 30 table that is 15 and 29 smallest chips. A tie that cost 150, with a smallest chip of 10, was sold a premium of 10 that paid 300; a share of 1,070 was sold 40, which paid 1,200. With losses of 100 to 1,000 smallest chips and rounding to the nearest, about a quarter of the quotes paid more than a smallest chip over.

## Options considered

- Leave the prices and say how far over they can go: the insurer still pays well over the pot it insures.
- A hard ceiling, with no payout above it at all: a ceiling that is not a whole number of smallest chips would then lose the chip that reaches it.
- **Step the premium down until its payout is less than one smallest chip over the ceiling**: the rule's rounding still sets the premium, and what it can add to the payout is less than the one chip that rounding is about.

## Decision

- With `rounding.chips` known, the most premium on sale is the ceiling over the odds, rounded by the rule as before, then one smallest chip less for as long as its payout, any refunded premium included, is a smallest chip or more over the ceiling.
- When one smallest chip of premium still pays that much over, there is no insurance on the pot (`pot-too-small`), as when the premium rounds to nothing.
- The premium is never stepped up. A quote that was within a smallest chip of its ceiling is priced as before, and so is every rule that rounds down.
- 保本, 半池 and a typed premium are held to the most on sale, as they were, so none of them pays a smallest chip over either.
- A rule without rounding is not touched: its whole-chip edges ([ADR 0032](0032-insurance-covers-priced-by-payout.md)) already keep every payout within the ceiling.
- Insurance already bought keeps the premium and the payout it was recorded with.

## Consequences

- A ceiling that is a whole number of smallest chips is never passed. One that is not can be passed to the next whole number of them, and no further.
- Rounding up to the smallest chip seldom takes the largest cover's premium up any more, since nearly any step up pays a chip over; it still rounds 保本, 半池 and the payouts up.
- Small pots at long odds lose their insurance sooner than before: with a smallest chip of 10 at 30, a ceiling of 290 or less has none.
- A street's cover limit is still the premium that reaches it, rounded by the rule. Its payout can be over that limit by more than a smallest chip, though never over the ceiling by one.
- This replaces the line of ADR 0037 that lets 满池 pay a little more than the pot share when rounded up.
