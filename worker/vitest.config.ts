import { defineWorkersConfig } from '@cloudflare/vitest-pool-workers/config';

export default defineWorkersConfig({
  test: {
    poolOptions: {
      workers: {
        wrangler: { configPath: './wrangler.test.toml' },
        miniflare: {
          kvNamespaces: ['TRANSLATION_CACHE', 'RATE_LIMIT', 'BUDGET'],
        },
      },
    },
  },
});
