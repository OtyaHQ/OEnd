// Public recovery pages remain accessible; retired service APIs still never reach a datastore.
const PUBLIC_RECOVERY_PAGES = new Set(['/omy-play', '/omy-play/', '/download/omy-play', '/download/omy-play/', '/download/otya-player']);

export function isPublicClientDownloadPage(request) {
  const url = new URL(request.url);
  return (url.hostname === 'otya.site' || url.hostname === 'www.otya.site')
    && (request.method === 'GET' || request.method === 'HEAD')
    && !url.search && ['/download', '/download/'].includes(url.pathname);
}

export function isPublicLegacyMediaPage(request) {
  const url = new URL(request.url);
  return (url.hostname === 'otya.site' || url.hostname === 'www.otya.site')
    && (request.method === 'GET' || request.method === 'HEAD')
    && PUBLIC_RECOVERY_PAGES.has(url.pathname);
}
const PATHS = ['/omy-play', '/v1/omy', '/v1/omy-play', '/api/omy-play', '/api/omy', '/download/omy-play', '/download/otya-player', '/music', '/api/music', '/apk', '/latest', '/api/version', '/api/together', '/api/admin/release-workflow', '/check-update', '/api/app-config', '/otya-player', '/apps/otya-player', '/api/push', '/api/bookmarks', '/api/equalizer'];
export function isRetiredMediaPath(path) {
  if (typeof path !== 'string') return false;
  if (path === '/download' || path === '/download/') return true;
  return PATHS.some(prefix => path === prefix || path.startsWith(prefix + '/'));
}
export function retiredMediaResponse(request) {
  const url = new URL(request.url);
  const path = url.pathname;
  const api = path.startsWith('/api/') || path.startsWith('/v1/') || path.startsWith('/apk') || path === '/latest' || path === '/check-update' || url.hostname === 'api.otya.site';
  const headers = {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex', 'X-Otya-Product-State': 'retired'};
  const content = api ? JSON.stringify({ error: 'product_retired', message: 'This service has been discontinued.', website: 'https://otya.site' }) : '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Service discontinued | Otya</title></head><body style="font:1rem system-ui,sans-serif;color:#08265c;background:#f7faff;margin:0;padding:3rem 1.5rem"><main style="max-width:34rem;margin:auto"><a href="https://otya.site" style="font-size:2rem;font-weight:900;color:#08265c;text-decoration:none">Otya</a><h1>This service has been discontinued.</h1><p>Visit Otya for shop services, account access and customer support.</p><p><a href="https://otya.site/apps">Explore Otya</a> · <a href="https://otya.site/help">Get help</a></p></main></body></html>';
  headers['Content-Type'] = api ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8';
  headers['Content-Security-Policy'] = "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
  headers['Strict-Transport-Security'] = 'max-age=31536000';
  return new Response(request.method === 'HEAD' ? null : content, { status: 410, headers });
}
