import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  migrateLegacyDevuseData,
  NativeDevuseSettingsStore,
  SafeStorageSecretStore,
} from './devuse-settings'

test('NativeDevuseSettingsStore enforces arming minimum and persists allowedProjectDirs', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devuse-settings-'))
  try {
    const store = new NativeDevuseSettingsStore(tmp)
    assert.equal(store.getSettings().armingDelayMs, 3000)

    store.updateSettings({
      armingDelayMs: 100,
      allowedProjectDirs: ['C:\\Projects\\MyApp'],
      describeModelName: 'gpt-4o-mini',
    })

    const reloaded = new NativeDevuseSettingsStore(tmp)
    assert.equal(reloaded.getSettings().armingDelayMs, 3000)
    assert.deepEqual(reloaded.getSettings().allowedProjectDirs, ['C:\\Projects\\MyApp'])
    assert.equal(reloaded.getSettings().describeModelName, 'gpt-4o-mini')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('SafeStorageSecretStore encrypts and decrypts secrets without plaintext', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devuse-secrets-'))
  try {
    const fakeSafeStorage = {
      isEncryptionAvailable: () => true,
      encryptString: (s: string) => Buffer.from(`enc:${s}`, 'utf8'),
      decryptString: (b: Buffer) => b.toString('utf8').replace(/^enc:/, ''),
    }
    const secrets = new SafeStorageSecretStore(tmp, fakeSafeStorage)
    secrets.setSecret('vlmApiKey', 'sk-secret-123')
    assert.equal(secrets.getSecret('vlmApiKey'), 'sk-secret-123')

    const rawDisk = fs.readFileSync(path.join(tmp, 'secrets.json'), 'utf8')
    assert.equal(rawDisk.includes('sk-secret-123'), false)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('migrateLegacyDevuseData copies legacy files without overwriting newer ones', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devuse-migrate-'))
  const legacy = path.join(tmp, 'legacy')
  const target = path.join(tmp, 'target')
  try {
    fs.mkdirSync(legacy, { recursive: true })
    fs.mkdirSync(target, { recursive: true })
    fs.writeFileSync(path.join(legacy, 'app-index.json'), '{"v":1}', 'utf8')
    fs.writeFileSync(path.join(legacy, 'app-locations.json'), '{"v":1}', 'utf8')
    fs.writeFileSync(path.join(target, 'app-index.json'), '{"v":2}', 'utf8')

    const migrated = migrateLegacyDevuseData(target, [legacy])
    assert.deepEqual(migrated, ['app-locations.json'])
    assert.equal(fs.readFileSync(path.join(target, 'app-index.json'), 'utf8'), '{"v":2}')
    assert.equal(fs.readFileSync(path.join(target, 'app-locations.json'), 'utf8'), '{"v":1}')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})
