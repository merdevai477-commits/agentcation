import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { buildChromeLaunchArgs, listChromeProfiles } from './devuse-chrome'

test('listChromeProfiles parses Chrome Local State info_cache cleanly', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devuse-chrome-'))
  try {
    const localState = path.join(tmp, 'Local State')
    fs.writeFileSync(
      localState,
      JSON.stringify({
        profile: {
          info_cache: {
            Default: { name: 'Personal', user_name: 'alice@gmail.com' },
            'Profile 1': { gaia_name: 'Work Account', user_name: 'work@company.com' },
          },
        },
      }),
      'utf8',
    )

    const profiles = listChromeProfiles(localState)
    assert.equal(profiles.length, 2)
    assert.equal(profiles[0]?.directory, 'Default')
    assert.equal(profiles[0]?.label, 'Personal (alice@gmail.com)')
    assert.equal(profiles[1]?.directory, 'Profile 1')
    assert.equal(profiles[1]?.label, 'Work Account (work@company.com)')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('buildChromeLaunchArgs enforces safe profile names and https-only URLs', () => {
  assert.deepEqual(buildChromeLaunchArgs('Profile 1', 'https://railway.app'), [
    '--profile-directory=Profile 1',
    'https://railway.app',
  ])
  assert.deepEqual(buildChromeLaunchArgs('Default'), ['--profile-directory=Default'])
  assert.throws(() => buildChromeLaunchArgs('Default', 'http://insecure.local'), /https/)
})
