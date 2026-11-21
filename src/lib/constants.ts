export const OTYA = {
  name: 'Otya',
  player: 'Omy Play',
  ai: 'O',
  auth: 'OID',
  console: 'O private workspace',
  backend: 'OEnd',
  website: 'https://otya.site',
  supportEmail: 'support@otya.site',
  noReplyEmail: 'noreply@otya.site',
  telegramChannel: 'https://t.me/otyaplayer',
  telegramSupport: 'https://t.me/OtyaPlayerBot',
  description: 'Otya brings together its public digital products, shop services and shared account experience. Omy Play remains local-first and works offline for core playback, with nearby Send, Watch Together and Private media features.',
} as const;

export const SITE_CONFIG = {
  name: OTYA.name,
  ownerName: OTYA.name,
  url: OTYA.website,
  description: OTYA.description,
  email: OTYA.supportEmail,
  telegram: OTYA.telegramSupport,
  telegramChannel: OTYA.telegramChannel,
  address: 'Uganda',
  social: {},
} as const;
