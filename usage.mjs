const DAY = 86_400_000;

export function isDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function shift(date, days) {
  return new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
}

function daysBetween(from, to) {
  const days = [];
  for (let date = from; date <= to; date = shift(date, 1)) days.push(date);
  return days;
}

export function prepareUsage(raw) {
  const groups = new Map();
  const seen = new Set();
  const quality = {
    sourceRows: raw.length, duplicateRows: 0, normalizedRows: 0, conflictingRows: 0,
  };
  for (const source of raw) {
    const service = source.service.trim().toLowerCase();
    if (service !== source.service) quality.normalizedRows++;
    const { date, region, requests, errors, p95_ms, cost_usd } = source;
    const key = JSON.stringify([date, service, region, requests, errors, p95_ms, cost_usd]);
    if (seen.has(key)) {
      quality.duplicateRows++;
      continue;
    }
    seen.add(key);
    const identity = JSON.stringify([date, service, region]);
    const group = groups.get(identity) ?? [];
    group.push({
      date, service, region, requests, errors,
      latency: Number.isFinite(p95_ms) && p95_ms >= 0 ? p95_ms : null,
      cents: Number.isFinite(cost_usd) && cost_usd >= 0 ? Math.round(cost_usd * 100) : null,
    });
    groups.set(identity, group);
  }

  const rows = [];
  for (const group of groups.values()) {
    if (group.length === 1) rows.push(group[0]);
    else quality.conflictingRows += group.length;
  }
  const dates = raw.map(row => row.date).sort();
  return {
    rows, quality,
    services: [...new Set(raw.map(row => row.service.trim().toLowerCase()))].sort(),
    from: dates[0],
    to: dates.at(-1),
  };
}

function metrics(rows) {
  const requests = rows.reduce((sum, row) => sum + row.requests, 0);
  const errors = rows.reduce((sum, row) => sum + row.errors, 0);
  const costs = rows.flatMap(row => row.cents === null ? [] : [row.cents]);
  return {
    requests, errors,
    rate: requests ? errors / requests : null,
    cost: costs.length ? costs.reduce((sum, cents) => sum + cents, 0) / 100 : null,
    missingCosts: rows.length - costs.length,
  };
}

export function dashboard(dataset, { service = '', from = dataset.from, to = dataset.to } = {}) {
  const services = service ? [service] : dataset.services;
  const rows = dataset.rows.filter(row => services.includes(row.service) && row.date >= from && row.date <= to);
  const days = daysBetween(from, to);
  const daily = days.map(date => {
    const observed = rows.filter(row => row.date === date);
    return { date, reporting: new Set(observed.map(row => row.service)).size, ...metrics(observed) };
  });
  const breakdown = services.map(name => {
    const observations = rows.filter(row => row.service === name);
    const present = new Set(observations.map(row => row.date));
    const missingDates = days.filter(date => !present.has(date));
    const latencies = observations.flatMap(row => row.latency === null ? [] : [row.latency]).sort((a, b) => a - b);
    const mid = Math.floor(latencies.length / 2);
    const typicalP95 = !latencies.length ? null
      : latencies.length % 2 ? latencies[mid]
      : (latencies[mid - 1] + latencies[mid]) / 2;
    let change = null;
    if (days.length >= 14 && !missingDates.some(date => date >= shift(to, -13))) {
      const boundary = shift(to, -6);
      const previous = metrics(observations.filter(row => row.date >= shift(to, -13) && row.date < boundary));
      const recent = metrics(observations.filter(row => row.date >= boundary));
      if (previous.rate !== null && recent.rate !== null) {
        change = { previous: previous.rate, recent: recent.rate, points: (recent.rate - previous.rate) * 100 };
      }
    }
    return {
      name, regions: [...new Set(dataset.rows.filter(row => row.service === name).map(row => row.region))].sort(),
      ...metrics(observations), typicalP95, missingDates,
      missingLatencies: observations.length - latencies.length, change,
    };
  });
  const alerts = breakdown.filter(row => row.change?.points >= 0.25)
    .sort((a, b) => b.change.points - a.change.points)
    .map(row => ({ service: row.name, ...row.change }));
  return {
    from, to, service, daily, breakdown, alerts,
    summary: metrics(rows),
    quality: {
      ...dataset.quality,
      expectedDays: days.length * services.length,
      observedDays: daily.reduce((count, day) => count + day.reporting, 0),
      missingLatencies: breakdown.reduce((count, row) => count + row.missingLatencies, 0),
    },
  };
}
