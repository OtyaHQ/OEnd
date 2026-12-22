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
  description: 'Otya connects customers to shop services, account security and support with one secure account. Omy Play is a legacy media product entering retirement.',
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
