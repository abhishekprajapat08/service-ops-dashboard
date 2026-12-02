const get = id => document.getElementById(id);
const set = (id, value) => { get(id).textContent = value; };
const integer = new Intl.NumberFormat('en-US');
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const number = value => integer.format(value);
const rate = value => value === null ? '—' : (value * 100).toFixed(2) + '%';
const cost = value => value === null ? '—' : dollars.format(value);
const points = value => (value > 0 ? '+' : '') + value.toFixed(2) + ' pp';
const date = value => dateFormat.format(new Date(value));
const range = (from, to) => from === to ? date(from) : date(from) + ' – ' + date(to);
const plural = (count, label) => count + ' ' + label + (count === 1 ? '' : 's');

let meta;
let current;
let pending;

async function fetchJSON(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Usage data could not be loaded.');
  return data;
}

function svgElement(tag, attributes, content) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (content !== undefined) element.textContent = content;
  return element;
}

function renderChart() {
  const { daily, breakdown } = current;
  const container = get('chart');
  const width = Math.max(245, container.clientWidth);
  const height = width < 420 ? 151 : 178;
  const left = 49;
  const right = width - 15;
  const top = 12;
  const baseline = height - 25;
  const peak = Math.max(0, ...daily.map(row => row.rate ?? 0)) * 100;
  const step = Math.max(.25, Math.ceil(peak) / 4);
  const x = index => daily.length === 1 ? (left + right) / 2 : left + index * (right - left) / (daily.length - 1);
  const y = percent => baseline - percent / (step * 4) * (baseline - top);
  const plot = svgElement('svg', {
    viewBox: [0, 0, width, height].join(' '), role: 'img', 'aria-labelledby': 'plot-title plot-description',
  });
  plot.append(svgElement('title', { id: 'plot-title' }, 'Daily error rate'));
  plot.append(svgElement('desc', { id: 'plot-description' }, daily.map(row =>
    date(row.date) + ': ' + (row.rate === null ? 'unavailable' : rate(row.rate))
    + ' (' + row.reporting + ' of ' + breakdown.length + ' services reporting)').join('. ')));
  for (let tick = 0; tick <= 4; tick++) {
    const value = step * tick;
    plot.append(svgElement('line', { x1: left, x2: right, y1: y(value), y2: y(value), stroke: '#dce6e0' }));
    plot.append(svgElement('text', { x: left - 8, y: y(value) + 4, 'text-anchor': 'end' }, value + '%'));
  }
  const labelCount = Math.min(daily.length, Math.max(2, Math.floor(width / 105)));
  for (let label = 0; label < labelCount; label++) {
    const index = labelCount === 1 ? 0 : Math.round(label * (daily.length - 1) / (labelCount - 1));
    const anchor = index === 0 ? 'start' : index === daily.length - 1 ? 'end' : 'middle';
    plot.append(svgElement('text', { x: x(index), y: height - 5, 'text-anchor': anchor }, date(daily[index].date)));
  }
  for (let i = 1; i < daily.length; i++) {
    const before = daily[i - 1];
    const after = daily[i];
    if (before.rate === null || after.rate === null) continue;
    const complete = before.reporting === breakdown.length && after.reporting === breakdown.length;
    plot.append(svgElement('line', {
      x1: x(i - 1), x2: x(i), y1: y(before.rate * 100), y2: y(after.rate * 100),
      stroke: '#147b67', 'stroke-width': 2.5, 'stroke-dasharray': complete ? 'none' : '4 4',
    }));
  }
  daily.forEach((row, index) => {
    if (row.rate === null) return;
    const complete = row.reporting === breakdown.length;
    const dot = svgElement('circle', {
      cx: x(index), cy: y(row.rate * 100), r: complete ? 3 : 4, stroke: '#147b67',
      'stroke-width': 1.75, fill: complete ? '#147b67' : 'white',
    });
    dot.append(svgElement('title', {}, date(row.date) + ' · ' + rate(row.rate) + ' · '
      + row.reporting + '/' + breakdown.length + ' reporting'));
    plot.append(dot);
  });
  container.replaceChildren(plot);
  const partial = daily.filter(row => row.reporting > 0 && row.reporting < breakdown.length);
  const unavailable = daily.filter(row => row.rate === null);
  const notes = [];
  if (partial.length) notes.push('Dashed segments indicate partial coverage (' + partial.map(row => date(row.date)).join(', ') + ').');
  if (unavailable.length) notes.push(plural(unavailable.length, 'day') + ' without a usable error rate.');
  if (!notes.length) notes.push('All selected services reported on every day shown.');
  set('chart-note', notes.join(' '));
}

function renderTable() {
  const query = get('search').value.trim().toLowerCase();
  const matches = current.breakdown.filter(row => [row.name, ...row.regions].some(value => value.includes(query)));
  const sorted = [...matches].sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || a.name.localeCompare(b.name));
  const rows = sorted.map(row => {
    const tr = document.createElement('tr');
    const service = document.createElement('th');
    service.scope = 'row';
    service.textContent = row.name;
    const region = document.createElement('span');
    region.className = 'region';
    region.textContent = row.regions.join(', ');
    service.append(region);
    tr.append(service);
    const missing = row.missingDates.length;
    const length = current.daily.length;
    const values = [
      missing === length ? '—' : number(row.requests), rate(row.rate),
      row.change === null ? '—' : points(row.change.points),
      row.typicalP95 === null ? '—' : number(row.typicalP95) + ' ms',
      cost(row.cost) + (row.missingCosts ? ' *' : ''),
      (length - missing) + '/' + length + ' days',
    ];
    values.forEach((value, index) => {
      const td = document.createElement('td');
      td.textContent = value;
      if ((index === 2 && row.change?.points >= .25) || (index === 5 && missing)) td.className = 'cell-emphasis';
      if (index === 3 && row.missingLatencies) td.title = plural(row.missingLatencies, 'missing latency value');
      if (index === 4 && row.missingCosts) td.title = plural(row.missingCosts, 'unknown cost');
      if (index === 5 && missing) td.title = 'Missing ' + row.missingDates.map(value => date(value)).join(', ');
      tr.append(td);
    });
    return tr;
  });
  if (!rows.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 7;
    td.className = 'empty';
    td.textContent = 'No services match your search.';
    tr.append(td);
    rows.push(tr);
  }
  get('rows').replaceChildren(...rows);
  set('table-caption', sorted.length + ' of ' + current.breakdown.length + ' services · highest error rate first');
}

function renderAlert() {
  const [alert] = current.alerts;
  get('comparison').hidden = !alert;
  get('review-service').hidden = !alert || Boolean(current.service);
  if (!alert) {
    const comparable = current.breakdown.filter(row => row.change !== null).length;
    set('alert-name', comparable ? 'No qualifying increase' : 'Comparison unavailable');
    set('alert-text', comparable ? 'Checked ' + comparable + ' of ' + plural(current.breakdown.length, 'selected service') + '.'
      : 'A comparison needs 14 consecutive reporting days for a service.');
    return;
  }
  set('alert-name', alert.service);
  set('alert-text', 'Error rate rose ' + alert.points.toFixed(2) + ' percentage points in the most recent week.');
  const dates = current.daily.map(row => row.date);
  set('previous-period', range(dates.at(-14), dates.at(-8)));
  set('recent-period', range(dates.at(-7), dates.at(-1)));
  set('previous-rate', rate(alert.previous));
  set('recent-rate', rate(alert.recent));
}

function render() {
  const { summary, quality } = current;
  get('dashboard').hidden = false;
  set('requests', quality.observedDays ? number(summary.requests) : '—');
  set('request-detail', quality.observedDays + ' of ' + quality.expectedDays + ' service-days reported');
  set('rate', rate(summary.rate));
  set('error-detail', quality.observedDays ? number(summary.errors) + ' failed requests' : 'No requests reported');
  set('cost', cost(summary.cost));
  set('cost-detail', summary.missingCosts ? plural(summary.missingCosts, 'unknown cost') + ' excluded' : 'USD across reported service-days');
  set('coverage', quality.observedDays + '/' + quality.expectedDays + ' service-days');
  const missing = quality.expectedDays - quality.observedDays;
  set('quality-note', 'Source cleanup: ' + plural(quality.duplicateRows, 'duplicate row') + ' removed and '
    + plural(quality.normalizedRows, 'service label') + ' normalized to lowercase. '
    + plural(quality.conflictingRows, 'conflicting row') + ' excluded. Current filters: '
    + plural(missing, 'missing service-day') + ', ' + plural(summary.missingCosts, 'unknown cost') + ', and '
    + plural(quality.missingLatencies, 'missing latency value') + '. Totals use reporting days only. '
    + 'Negative cost is treated as unknown. The median p95 uses available daily p95 values.');
  renderChart();
  renderAlert();
  renderTable();
}

function status(message, error = false) {
  set('status', message);
  get('status').classList.toggle('error', error);
}

async function apply() {
  pending?.abort();
  const controller = new AbortController();
  pending = controller;
  const params = new URLSearchParams(new FormData(get('filters')));
  if (params.get('from') > params.get('to')) {
    status('Choose a start date on or before the end date.' + (current ? ' Previous results are still shown.' : ''), true);
    return;
  }
  status('Loading usage data…');
  try {
    const data = await fetchJSON('/api/usage?' + params, { signal: controller.signal });
    if (controller.signal.aborted) return;
    current = data;
    render();
    status((current.service || 'All services') + ' · ' + range(current.from, current.to));
  } catch (error) {
    if (!controller.signal.aborted) {
      status((error instanceof TypeError ? 'Unable to reach the usage API.' : error.message)
        + (current ? ' Previous results are still shown.' : ' Reload to try again.'), true);
    }
  }
}

function reset() {
  get('service').value = '';
  get('from').value = meta.from;
  get('to').value = meta.to;
  get('search').value = '';
  apply();
}

async function init() {
  try {
    meta = await fetchJSON('/api/meta');
    for (const name of meta.services) get('service').add(new Option(name, name));
    for (const field of ['from', 'to']) {
      get(field).min = meta.from;
      get(field).max = meta.to;
    }
    set('dataset-range', range(meta.from, meta.to) + ', ' + meta.to.slice(0, 4));
    get('filters').addEventListener('submit', event => { event.preventDefault(); apply(); });
    get('reset').addEventListener('click', reset);
    get('search').addEventListener('input', () => { if (current) renderTable(); });
    get('review-service').addEventListener('click', () => {
      get('service').value = current.alerts[0].service;
      get('from').value = current.from;
      get('to').value = current.to;
      get('search').value = '';
      get('service').focus();
      apply();
    });
    new ResizeObserver(() => { if (current) renderChart(); }).observe(get('chart'));
    reset();
  } catch {
    status('Unable to load the dataset. Reload to try again.', true);
  }
}

init();
