import { defineConfig } from 'vite';
export default defineConfig({
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', (outgoing, incoming) => {
            // Translate only a browser request from this Vite server's own
            // origin. Cross-origin requests retain their Origin and are denied.
            const origin = incoming.headers.origin;
            if (origin === `http://${incoming.headers.host}` || origin === `https://${incoming.headers.host}`) outgoing.setHeader('Origin', 'http://127.0.0.1:8787');
          });
        },
      },
    },
  },
  build: { target: 'es2022' },
});
