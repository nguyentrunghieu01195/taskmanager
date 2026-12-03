import process from 'node:process';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.VITE_API_BASE_URL;

  return {
    plugins: [react()],
    server: {
      host: 'taskmanager',
      port: 5173,
      ...(command === 'serve' && apiTarget
        ? {
            proxy: {
              '/api-proxy': {
                target: apiTarget,
                changeOrigin: true,
                secure: false,
                rewrite: (path) => path.replace(/^\/api-proxy/, ''),
                configure: (proxy) => {
                  proxy.on('proxyReq', (proxyReq) => {
                    if (proxyReq.getHeader('origin')) {
                      proxyReq.setHeader('origin', apiTarget);
                    }
                  });
                  proxy.on('proxyRes', (proxyRes) => {
                    const setCookie = proxyRes.headers['set-cookie'];
                    if (Array.isArray(setCookie)) {
                      proxyRes.headers['set-cookie'] = setCookie.map((cookie) =>
                        cookie
                          .replace(/;\s*Secure/gi, '')
                          .replace(/;\s*SameSite=None/gi, '; SameSite=Lax')
                          .replace(/;\s*Domain=[^;]+/gi, ''),
                      );
                    }
                  });
                },
              },
            },
          }
        : {}),
    },
  };
});
