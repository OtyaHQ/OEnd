import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, copyFile, readFile, writeFile, rm, symlink } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = fileURLToPath(new URL('../', import.meta.url))
const icon = 'apps/otya-client/assets/brand/otya-master-icon.png'
const mark = 'public/brand/otya-master-mark.webp'
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

test('exact approved v2 originals produce local current-brand assets and reject tampering', async () => {
  assert.equal(sha(await readFile(root + icon)), '455e9c381210997752dfd9af15454822ca0253ce3082aff5ed45241e200d4a3b')
  assert.equal(sha(await readFile(root + mark)), '2f1694daa4aada8777ee3d4a593d380c091ed96eeb0af6b561a637f6d54138b3')
  const temp = await mkdtemp(join(tmpdir(), 'otya-brand-'))
  try {
    // Resolve the same installed dependency in the isolated build.
    await symlink(join(root, 'node_modules'), join(temp, 'node_modules'), 'junction')
    for (const path of [icon, mark, 'scripts/sync-brand-assets.mjs']) {
      await mkdir(join(temp, path, '..'), { recursive: true })
      await copyFile(root + path, join(temp, path))
    }
    const old = join(temp, 'public/otya-product-opoint.webp')
    await writeFile(old, 'obsolete generated output')
    execFileSync(process.execPath, [join(temp, 'scripts/sync-brand-assets.mjs')], { cwd: tmpdir() })
    for (const [path, width, height, format] of [
      ['public/otya-app-icon.webp', 512, 512, 'webp'],
      ['public/otya-app-icon-192.webp', 192, 192, 'webp'],
      ['public/otya-release-card.jpg', 1200, 630, 'jpeg'],
    ]) {
      const data = await sharp(join(temp, path)).metadata()
      assert.deepEqual([data.width, data.height, data.format], [width, height, format])
    }
    await assert.rejects(readFile(old), { code: 'ENOENT' })
    const card = await readFile(join(temp, 'public/otya-release-card.jpg'))
    await writeFile(join(temp, mark), 'tampered')
    const failed = spawnSync(process.execPath, [join(temp, 'scripts/sync-brand-assets.mjs')])
    assert.notEqual(failed.status, 0)
    assert.match(failed.stderr.toString(), /checksum mismatch/)
    assert.deepEqual(await readFile(join(temp, 'public/otya-release-card.jpg')), card)
  } finally { await rm(temp, { recursive: true, force: true }) }
})
