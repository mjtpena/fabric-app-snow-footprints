# Snow Footprints

Learn how each store's footfall responds to snow, cold, rain, and wind from its own hourly counts, strip the weather out to compare stores fairly, and use tomorrow's forecast to propose staffing hours. Event days are excluded from the fit and overrides are logged. Snow Footprints models aggregate store-hours of visitors and never tracks individuals.

![Screenshot](apps/snow-footprints/docs/screenshot.png)


## This repository

```text
apps/snow-footprints/   the app: React + Vite frontend, Rayfin data model (rayfin/), tests, demo walkthrough
shared/         shared package (@x10/shared): data store, sign-in runtime, UI kit, charts
tools/          deploy, seed, SQL and secrets-check scripts
```

Quick start (no Fabric tenant needed, runs in demo mode with sample data):

```bash
npm install
npm run dev
```

## The problem and method

A retail group compares stores on visitors and sales, yet snow, cold, and wind routinely shift footfall by a third on the same weekday. A store that "missed target" in a snowstorm may have outperformed its peers, while next-day staffing is often copied from last week's roster without regard to tomorrow's forecast. Snow Footprints fits a ridge-regularised Poisson regression with a clean-week median baseline offset (IRLS, `λ = 1`, `≤ 25` iterations) per store, computes a comparable Weather-Normalised Index (WNI) and 80% overdispersed forecast interval (`φ = max(1, Pearson χ² / (n − p))`), and flags staffing calls whenever forecast staff hours diverge from the roster baseline by 15% or more.

## What it looks like

The home centrepiece is a top-down winter high street under fresh snow with eight shop doorways behind engraved brass nameplates and warm window light spilling onto the pavement. For the selected day and hour, paired bootprints walk from the central footpath to each doorway — one pair per 10 visitors — with dark prints for actual counts, pale ghost prints for forecast expectation, and snow-filled holes where actual trails expectation.

- **Lenses (`1`–`5`):** Actual vs Expected, Weather Impact (%), WNI, Staffing Gap, Conversion.
- **Tools:** **Doormat** (counter CSV import with row errors + manual count entry), **Weather Desk** (forecast entry + EventLift overrides), **Trail** (day replay + IRLS coefficients), **Roster Nudge** (staffing calls + admin constants), **Thaw Report** (weather-normalised league table).
- **Fallbacks:** Full deterministic SVG high street under `?nowebgl` or reduced motion, plus an accessible Store × Hour list view (`L`).

## Prerequisites

- Microsoft Fabric Apps workload enabled on a Fabric capacity with Edit permission in your workspace.
- Node.js 20+ (Node 24 recommended).
- Store planners and retail ops leads signed in with Entra ID.

## Run locally

```bash
# From the repository root
npm install

# Offline demo mode (in-memory store, deterministic seed, persona switcher)
npm run dev -w @x10/snow-footprints

# Live Fabric mode
npm run dev:fabric -w @x10/snow-footprints
```

## Deploy

```bash
cd apps/snow-footprints
npx rayfin up --workspace-id <workspace-id>
```

## Seed

```bash
cd apps/snow-footprints
npm run seed:fabric -- --admin-email you@org.com
```

The first persona (`Hannah Brooks`, Retail Ops Lead) is the default admin in demo mode. In Fabric mode, pass `--admin-email` to grant admin rights to your ops lead.

## How it works

### Entities

| Entity | Key fields | Row-level security |
| --- | --- | --- |
| `Shop` | `name`, `format`, `region`, `openHour`, `closeHour`, `createdBy` | Authenticated read; create/update/delete `claims.sub.eq(item.createdBy)` |
| `HourlyCount` | `shopId`, `hour`, `visitors`, `transactions`, `flagged`, `createdBy` | Authenticated read; create/update/delete `claims.sub.eq(item.createdBy)` |
| `WeatherHour` | `region`, `hour`, `tempC`, `snowMmHr`, `rainMmHr`, `windKmh`, `isForecast`, `createdBy` | Authenticated read; create/update/delete `claims.sub.eq(item.createdBy)` |
| `EventLift` | `shopId?`, `day`, `liftPct`, `reason` (20–200), `createdBy` | Authenticated read; create/update/delete `claims.sub.eq(item.createdBy)` |
| `StaffingCall` | `shopId`, `day`, `extraStaffHours`, `modelLiftPct`, `reason?`, `createdBy` | Authenticated read; create/update/delete `claims.sub.eq(item.createdBy)` |

### Rules & security enforcement

- **Clean-week baseline (Rule 1):** Median of last 4 clean same-hour-of-week counts (`snow ≤ 0.2 mm/h`, `temp ≥ 0 °C`, unflagged). Fewer than 3 clean weeks remains `"calibrating"` with no forecast.
- **IRLS Poisson fit (Rule 2):** `ln μ = ln base + β·x`, ridge `λ = 1`, `≤ 25` iterations, excluding flagged hours and EventLift days.
- **WNI & 80% interval (Rule 3):** `WNI = (actual / exp(β·x)) / base`; `μ ± 1.2816 √(φ μ)`.
- **Staffing (Rule 4):** `max(2, ceil(visitors / 14))` staff-hours/hour; calls proposed at `≥ 15%` daily variance.
- **EventLift (Rule 5):** 20+ character reason required; expires at day end and excludes that day from later fits.
- **Admin-only constants:** Editing ridge `λ`, visitors per staff-hour, and proposal threshold is enforced in `src/domain/store.ts` (`PermissionError`).

## Known limits

- Unique `(shopId, hour)` on `HourlyCount` and admin-only model constant updates are enforced in the domain layer rather than database constraints.
- Snow Footprints supports retail roster and performance planning; it is not legal, employment, or compliance advice.

## Later

- Automated hourly ingest from door-counter webhooks and regional weather APIs via Rayfin user-defined functions.
- Export approved staffing calls directly to workforce management rosters.

## Gallery

- **Title:** 12 Days of Fabric Apps: Day 10.6 – Snow Footprints
- **Blurb:** Snow, cold, and wind can swing retail store footfall by a third on the same weekday, skewing store comparisons and next-day rosters. Snow Footprints fits a ridge-regularised Poisson model to each shop's hourly counts, strips weather out into a fair Weather-Normalised Index, and turns tomorrow's snow forecast into concrete staffing calls. Walk a top-down snowy high street where paired bootprints reveal actual visitors, ghost expectations, and snow-filled shortfalls. Built with Microsoft Fabric Apps for AI at Work.
- **Tags:** `Partner | 12 Days of Fabric Apps`

## License

MIT. See [LICENSE](LICENSE).
