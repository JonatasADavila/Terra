// Wrangler's supported outboundService hook bridges workerd to proxy-aware Node
// networking during development. Production still uses native Workers fetch.
import { EnvHttpProxyAgent, fetch } from 'undici';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.XDG_CONFIG_HOME ??= join(tmpdir(), 'terra-config');
process.env.XDG_CACHE_HOME ??= join(tmpdir(), 'terra-cache');
const { unstable_startWorker } = await import('wrangler');

const dispatcher = new EnvHttpProxyAgent();
const worker = await unstable_startWorker({
  config: 'wrangler.jsonc',
  // Reuse securely injected cloud variables without writing credential files.
  bindings: Object.fromEntries(
    ['ORS_API_KEY', 'NOMINATIM_BASE_URL', 'OSRM_BASE_URL']
      .filter(name => process.env[name])
      .map(name => [name, { type: name === 'ORS_API_KEY' ? 'secret_text' : 'plain_text', value: process.env[name] }]),
  ),
  dev: {
    server: { hostname: '127.0.0.1', port: 8787 },
    inspector: false,
    outboundService: async request => {
      const response = await fetch(request.url, {
        method: request.method,
        headers: Object.fromEntries(request.headers),
        body: ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer(),
        dispatcher,
        signal: AbortSignal.timeout(15000),
      });
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers: Object.fromEntries(response.headers) });
    },
  },
});
await worker.ready;
console.log('Terra Mob API ready on port 8787 (TLS verification enabled).');
async function shutdown() { await worker.dispose(); await dispatcher.close(); process.exit(0); }
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
