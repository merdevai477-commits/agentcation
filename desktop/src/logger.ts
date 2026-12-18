import log from 'electron-log/main'
import { redactValue } from './redact'

log.initialize()
log.transports.file.level = 'info'
log.transports.file.maxSize = 2 * 1024 * 1024
log.transports.console.level = 'info'
log.hooks.push((message) => {
  message.data = message.data.map(redactValue)
  return message
})

export const logger = log
