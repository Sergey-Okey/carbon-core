import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  DEFAULT_TIMI_AVATAR,
  normalizeTimiAvatar,
  TIMI_AVATAR_DOTS,
  TIMI_AVATAR_OPTIONS,
  TIMI_COMPACT_SPHERE_DOTS,
  timiDriftPoint,
} from '../utils/timiAvatar.ts'

const read = (path) => readFile(new URL('../' + path, import.meta.url))

test('Timi offers three distinct dot patterns and restores a safe default', () => {
  assert.equal(normalizeTimiAvatar(null), DEFAULT_TIMI_AVATAR)
  assert.equal(normalizeTimiAvatar('constructor'), DEFAULT_TIMI_AVATAR)
  assert.equal(normalizeTimiAvatar('unknown'), DEFAULT_TIMI_AVATAR)
  assert.equal(TIMI_AVATAR_OPTIONS.length, 3)
  assert.equal(new Set(Object.values(TIMI_AVATAR_DOTS).map((dots) => JSON.stringify(dots))).size, 3)
  for (const { value } of TIMI_AVATAR_OPTIONS) {
    assert.equal(normalizeTimiAvatar(value), value)
    for (const [index, dot] of TIMI_AVATAR_DOTS[value].entries()) {
      const [x, y, r] = dot
      assert.ok(Math.hypot(x - 24, y - 24) + r <= 23)
      for (const phase of [1, 2]) {
        const [toX, toY] = timiDriftPoint(dot, index, phase)
        assert.ok(Math.hypot(toX - 24, toY - 24) + r <= 27.5)
        assert.notDeepEqual([toX, toY], [x, y])
      }
    }
  }
})

test('the default dot sphere has distinct sizes, depths and a lighter small avatar', () => {
  const sphere = TIMI_AVATAR_DOTS.sphere
  assert.equal(sphere.length, 60)
  assert.equal(TIMI_COMPACT_SPHERE_DOTS.length, 27)
  assert.ok(new Set(sphere.map((dot) => dot[2])).size > 20)
  assert.ok(Math.max(...sphere.map((dot) => dot[3])) - Math.min(...sphere.map((dot) => dot[3])) > 0.3)
})

test('the appearance setting uses the existing device preference and shared avatar', async () => {
  const store = String(await read('stores/settings.store.ts'))
  const settings = String(await read('components/settings/SettingsPanel.vue'))
  const avatar = String(await read('components/ai/TimiAvatar.vue'))
  assert.match(store, /timiAvatarStyle: timiAvatarStyle\.value/)
  assert.match(store, /normalizeTimiAvatar\(appearance\.timiAvatarStyle\)/)
  assert.match(settings, /:model-value="settingsStore\.timiAvatarStyle"/)
  assert.match(settings, /@update:model-value="settingsStore\.setTimiAvatarStyle"/)
  assert.match(avatar, /normalizeTimiAvatar\(settings\.timiAvatarStyle\)/)
  assert.match(avatar, /TIMI_AVATAR_DOTS\[styleName\.value\]/)
  assert.match(String(await read('components/base/TheHeader.vue')), /<HeaderBrand/)
  assert.match(String(await read('components/base/header/HeaderBrand.vue')), /src="\/favicon\.svg"/)
})

test('favicon, installed app and notification fallbacks have valid dimensions', async () => {
  const expected = {
    'favicon-16.png': 16, 'favicon-32.png': 32, 'apple-touch-icon.png': 180,
    'icon-192.png': 192, 'icon-256.png': 256, 'icon-512.png': 512,
    'timi-192.png': 192,
  }
  for (const [file, side] of Object.entries(expected)) {
    const png = await read('public/' + file)
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', file)
    assert.equal(png.readUInt32BE(16), side, file)
    assert.equal(png.readUInt32BE(20), side, file)
  }
  const ico = await read('public/app.ico')
  assert.equal(ico.readUInt16LE(2), 1)
  assert.equal(ico.readUInt16LE(4), 4)
  for (const [i, side] of [16, 32, 48, 256].entries()) {
    const entry = 6 + 16 * i
    const pngOffset = ico.readUInt32LE(entry + 12)
    assert.equal(ico[entry] || 256, side)
    assert.equal(ico.readUInt32BE(pngOffset + 16), side)
  }
  assert.notDeepEqual(await read('public/icon-192.png'), await read('public/timi-192.png'))
})
