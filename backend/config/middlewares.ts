import type { Core } from '@strapi/strapi';

const list = (value?: string): string[] =>
  (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Middlewares => {
  const origins = list(env('CORS_ORIGINS'));
  return [
    'strapi::logger',
    'strapi::errors',
    {
      // The portal is a different origin (Cloudflare Pages). Only the origins in
      // CORS_ORIGINS get a positive answer; everything else is refused here and,
      // in production, never reaches Strapi because the gateway allow-lists routes.
      name: 'strapi::security',
      config: {
        contentSecurityPolicy: {
          useDefaults: true,
          directives: {
            'connect-src': ["'self'", ...origins],
            'img-src': ["'self'", 'data:', 'blob:'],
            'media-src': ["'self'", 'data:', 'blob:'],
            upgradeInsecureRequests: null,
          },
        },
      },
    },
    {
      name: 'strapi::cors',
      config: {
        origin: origins,
        methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
        headers: ['Content-Type', 'Authorization', 'Origin', 'Accept'],
        keepHeaderOnError: true,
        maxAge: 600,
      },
    },
    'strapi::poweredBy',
    'strapi::query',
    {
      name: 'strapi::body',
      config: {
        // The public intake parses multipart itself with contract limits.
        multipart: false,
        jsonLimit: '256kb',
        formLimit: '256kb',
        textLimit: '256kb',
      },
    },
    'strapi::session',
    'global::manager-auth',
    'strapi::favicon',
    'strapi::public',
  ];
};

export default config;
