# Service Ops

An operations dashboard for the supplied October 2026 usage snapshot. It opens on all 30 days and highlights the service with the largest qualifying increase in error rate. Apply a service and date range to update every panel. Search narrows the breakdown table.

## Run

Use Node.js 22 or newer. No dependencies or install step.

```sh
npm start
```

Open http://127.0.0.1:3000. Run `npm test` to verify the data handling and API. The server uses `PORT` and `HOST` when provided.

## API

- `GET /api/meta` lists canonical service names and the available dates.
- `GET /api/usage` returns the totals, daily series, service breakdown, alerts, and coverage.
- The usage endpoint accepts optional `service`, `from`, and `to` parameters. Dates are inclusive and use YYYY-MM-DD. Omitting them selects the full range. Invalid dates or unknown service names return HTTP 400.

## Data handling

- Lowercased one Payments API label and removed one duplicate Payments API row.
- Kept the request and error counts on the Search row with a negative cost. Excluded its cost from the recorded spend total because its meaning is unknown.
- Kept both records with missing p95 values. The table shows the median of available daily p95 values, which is a typical day estimate.
- Excluded two conflicting Payments API rows for October 19 after normalization. They share a date, service, and region but disagree on every metric. Kept the missing Web Gateway observation on that date absent, too.
- Coverage counts service-days. The overall chart marks October 19 as partial. A selected service has a gap in its line for any date without an accepted observation.
- Calculated error rate as total errors divided by total requests. For alerts, compared the final two seven-day windows in the selected period, requiring all 14 reporting days for a service. An increase of 0.25 percentage points or more qualifies.

## With more time

Confirm negative cost semantics against billing records so legitimate credits can be included in spend.
