export const OTYA = {
  name: 'Otya',
  player: 'Omy Play',
  ai: 'O',
  auth: 'OID',
  console: 'O',
  backend: 'OEnd',
  website: 'https://otya.site',
  supportEmail: 'support@otya.site',
  noReplyEmail: 'noreply@otya.site',
  telegramChannel: 'https://t.me/otyaplayer',
  telegramSupport: 'https://t.me/OtyaPlayerBot',
  description: 'Otya brings together Omy Play, Opoint, Otya Account and Space, nearby sharing, Private media and practical tools. Core playback and nearby sharing remain local-first.',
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
