import type { Core } from '@strapi/strapi';

const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Server => ({
  host: env('HOST', '0.0.0.0'),
  port: env.int('PORT', 1337),
  app: {
    keys: env.array('APP_KEYS')!,
  },
  // Tailscale Funnel/Serve and the gateway sit in front of Strapi, so the client
  // address arrives in X-Forwarded-For. Strapi is only ever bound to loopback
  // (127.0.0.1:1337) or the compose network, never the internet.
  proxy: env.bool('PROXY', true),
  webhooks: {
    populateRelations: env.bool('WEBHOOKS_POPULATE_RELATIONS', false),
  },
});

export default config;
