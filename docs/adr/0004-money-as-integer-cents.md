# 0004. All money is integer cents

- Status: Accepted
- Date: 2026-10-28

## Context

Settlement has to be exact. JavaScript numbers are floating point, so `0.1 + 0.2 === 0.30000000000000004`,
and doing money math with decimals produces books that don't balance.

## Decision

- All money inside the system is **integer cents**, using the `Cents` type from `@holdem-knight/core` (`@holdem/core` until the product was named; a branded type, so it can't be mixed up with plain numbers).
- Convert to and from decimals only for display (`formatMoney`) and when parsing user input (`tryParseMoney`).
- Multiplying by a rate (rake, odds) must name a rounding mode explicitly (`half-up` / `floor` / `ceil`). Since 2026-12-17 the rate is given as a fraction of whole numbers (`multiply(hourly, minutes, 60, "half-up")`) and worked out exactly: as a decimal, ¥1 × 23/40 came to just under 57.5 cents and lost its half. An exact half rounds away from 0.
- An amount in blinds has at most two decimals and is turned into chips from its hundredths, so a cap of 1.15 BB at 100 is 115 chips (2026-12-17).
- Splitting money (dividing a pot, sharing a fee) uses `allocate`, which guarantees the parts add up to exactly the total.
- Money columns in the database use `bigint` (cents). As built, the database has none: the books are kept as the app's documents, with their amounts in integer cents inside ([ADR 0044](0044-books-in-postgres-as-documents.md)).

## Consequences

- Logic that conserves money gets fast-check property tests (large amounts of random data verifying that totals don't change).
- The chip-to-cash ratio is saved as a game setting, and chip counts are integers too.
