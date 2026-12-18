// Launches an agentcation:// deep link through the OS so cold-start, second-instance,
// and bad-state flows can be tested without typing into Win+R.
import { spawn } from 'node:child_process'

const url = process.argv[2]
if (!url || !url.toLowerCase().startsWith('agentcation://')) {
  console.error('Usage: node scripts/send-deep-link.mjs "agentcation://open?path=/dashboard"')
  process.exit(1)
}

if (process.platform === 'win32') {
  spawn('cmd.exe', ['/c', 'start', '', url], { stdio: 'inherit', windowsHide: true })
} else if (process.platform === 'darwin') {
  spawn('open', [url], { stdio: 'inherit' })
} else {
  spawn('xdg-open', [url], { stdio: 'inherit' })
}
