import { readFile, writeFile, rm } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

// The exact approved v2 originals are versioned with the project. No runtime
// network or older Cloudflare artwork is needed to build the website.
const root = fileURLToPath(new URL('../', import.meta.url))
const ASSETS = {
  icon: {
    source: 'apps/otya-client/assets/brand/otya-master-icon.png',
    sha256: '455e9c381210997752dfd9af15454822ca0253ce3082aff5ed45241e200d4a3b',
    format: 'png', width: 1024, height: 1024,
  },
  mark: {
    source: 'public/brand/otya-master-mark.webp',
    sha256: '2f1694daa4aada8777ee3d4a593d380c091ed96eeb0af6b561a637f6d54138b3',
    format: 'webp', width: 1024, height: 1024,
  },
}
const RETIRED_GENERATED_TARGETS = [
  'public/otya-mark-current.png',
  'public/otya-product-strip.webp',
  'public/otya-product-opoint.webp',
  'public/otya-product-omy-play.webp',
  'public/otya-product-otya-os.webp',
  'public/otya-product-ohub.webp',
  'public/otya-product-oid.webp',
  'public/otya-master-lockup.webp',
  'public/otya-company-footer.webp',
  'public/android-chrome-192x192.png',
  'public/android-chrome-512x512.png',
  'public/apple-touch-icon.png',
  'public/favicon-16x16.png',
  'public/favicon-32x32.png',
  'public/web-app-manifest-192x192.png',
  'public/web-app-manifest-512x512.png',
]

async function readApprovedAsset(asset) {
  const bytes = await readFile(root + asset.source)
  if (createHash('sha256').update(bytes).digest('hex') !== asset.sha256) {
    throw new Error(`Approved Otya artwork checksum mismatch: ${asset.source}`)
  }
  const metadata = await sharp(bytes).metadata()
  if (metadata.format !== asset.format || metadata.width !== asset.width || metadata.height !== asset.height) {
    throw new Error(`Approved Otya artwork dimensions/format mismatch: ${asset.source}`)
  }
  return bytes
}

async function sync() {
  // Validate all inputs before modifying any output.
  const [icon, mark] = await Promise.all([readApprovedAsset(ASSETS.icon), readApprovedAsset(ASSETS.mark)])
  const icon512 = await sharp(icon).resize({ width: 512, height: 512 }).webp({ lossless: true }).toBuffer()
  const icon192 = await sharp(icon).resize({ width: 192, height: 192 }).webp({ lossless: true }).toBuffer()

  // The social card uses the unchanged approved mark and ordinary text.
  // Retired product icons and the corporate banner are not part of the card.
  const canvas = Buffer.from(`<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
    <rect width="1200" height="630" fill="#F7FAFF"/>
    <rect x="0" y="0" width="1200" height="12" fill="#1677FF"/>
    <text x="530" y="270" font-family="DejaVu Sans,sans-serif" font-size="106" font-weight="700" fill="#08265C">Otya</text>
    <text x="534" y="332" font-family="DejaVu Sans,sans-serif" font-size="31" fill="#08265C">One ecosystem.</text>
    <text x="534" y="376" font-family="DejaVu Sans,sans-serif" font-size="31" fill="#08265C">Endless possibilities.</text>
    <text x="534" y="538" font-family="DejaVu Sans,sans-serif" font-size="22" fill="#315575">otya.site</text>
  </svg>`)
  const markForCard = await sharp(mark).resize(460, 460).png().toBuffer()
  const releaseCard = await sharp(canvas).composite([{ input: markForCard, left: 38, top: 85 }]).jpeg({ quality: 92 }).toBuffer()
  await Promise.all([
    writeFile(root + 'public/otya-app-icon.webp', icon512),
    writeFile(root + 'public/otya-app-icon-192.webp', icon192),
    writeFile(root + 'public/otya-release-card.jpg', releaseCard),
  ])
  await Promise.all(RETIRED_GENERATED_TARGETS.map(target => rm(root + target, { force: true })))
  console.log('Verified approved Otya v2 originals and generated a single-brand release card and icons locally.')
}

await sync()
