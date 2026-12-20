import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const desktopDir = path.resolve(__dirname, '..')
const engineDir = path.resolve(desktopDir, '..', 'packages', 'devuse-engine')
const tscBin = path.join(desktopDir, 'node_modules', 'typescript', 'bin', 'tsc')
const copyAssetsScript = path.join(engineDir, 'scripts', 'copy-assets.mjs')

execFileSync(process.execPath, [tscBin, '-p', path.join(engineDir, 'tsconfig.json')], {
  stdio: 'inherit',
})
execFileSync(process.execPath, [copyAssetsScript], { stdio: 'inherit' })

const targetDir = path.join(desktopDir, 'node_modules', '@devuse', 'engine')
fs.mkdirSync(path.dirname(targetDir), { recursive: true })
try {
  fs.rmSync(targetDir, { recursive: true, force: true })
} catch {
  /* ignore */
}
fs.mkdirSync(targetDir, { recursive: true })
fs.copyFileSync(path.join(engineDir, 'package.json'), path.join(targetDir, 'package.json'))
fs.cpSync(path.join(engineDir, 'dist'), path.join(targetDir, 'dist'), { recursive: true })
console.log('[sync-engine] built and materialized @devuse/engine into desktop/node_modules/@devuse/engine')
