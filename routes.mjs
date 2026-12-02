import { dashboard, isDate, prepareUsage } from './usage.mjs';

export function makeApp(raw, assets) {
  const dataset = prepareUsage(raw);
  return function handle(request) {
    const { pathname, searchParams } = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    const head = request.method === 'HEAD';
    function json(value, status = 200) {
      return new Response(head ? null : JSON.stringify(value), {
        status, headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }
    switch (pathname) {
      case '/api/meta':
        return json({ services: dataset.services, from: dataset.from, to: dataset.to });
      case '/api/usage': {
        const service = searchParams.get('service')?.trim().toLowerCase() ?? '';
        const from = searchParams.get('from') ?? dataset.from;
        const to = searchParams.get('to') ?? dataset.to;
        if (service && !dataset.services.includes(service)) return json({ error: 'Unknown service.' }, 400);
        if (!isDate(from) || !isDate(to) || from > to || from < dataset.from || to > dataset.to) {
          return json({ error: 'Choose a valid date range within the dataset.' }, 400);
        }
        return json(dashboard(dataset, { service, from, to }));
      }
    }
    const asset = Object.hasOwn(assets, pathname) ? assets[pathname] : null;
    if (!asset) return new Response(head ? null : 'Not found', { status: 404 });
    return new Response(head ? null : asset.body, { headers: { 'Content-Type': asset.type } });
  };
}
