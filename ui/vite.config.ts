import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(() => {
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
        // npm run dev uses the pre-prod lookup and alerts; builds are not affected. The lookup only answers
        // the weather pages, so the proxy sends the pre-prod page as Referer.
        proxy: {
          // DiCRA place search on the pre-prod API, which does not allow localhost itself. Listed before /api/.
          '/api/v2/': {
            target: 'https://api.dicra-pre-prod.dev2prod.co',
            changeOrigin: true,
          },
          '/api/': {
            target: 'https://weather.dicra-pre-prod.dev2prod.co',
            changeOrigin: true,
            headers: { referer: 'https://weather.dicra-pre-prod.dev2prod.co/' },
          },
          '/data/': {
            target: 'https://weather.dicra-pre-prod.dev2prod.co',
            changeOrigin: true,
          },
        },
      },
      plugins: [react()],
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
