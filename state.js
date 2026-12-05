import { readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(fileURLToPath(import.meta.url))

export function normalizeJid(value) {
  const input = String(value ?? '').trim().toLowerCase()
  if (!input) return null

  if (input.includes('@')) {
    const [local, domain] = input.split('@')
    if (!local || !domain) return null
    return `${local.split(':')[0]}@${domain}`
  }

  const digits = input.replace(/\D/g, '')
  if (digits.length < 8 || digits.length > 15) return null
  return `${digits}@s.whatsapp.net`
}

export function createStateStore(directory = ROOT) {
  const settingsPath = path.join(directory, 'settings.json')
  const ownersPath = path.join(directory, 'owner.json')

  async function readJson(filePath, fallback) {
    try {
      return JSON.parse(await readFile(filePath, 'utf8'))
    } catch (error) {
      if (error.code === 'ENOENT') return fallback
      throw error
    }
  }

  async function saveJson(filePath, value) {
    const temporaryPath = `${filePath}.tmp`
    await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
    await rename(temporaryPath, filePath)
  }

  async function load() {
    const [settings, ownerData] = await Promise.all([
      readJson(settingsPath, { prefix: '.', mode: 'public' }),
      readJson(ownersPath, { primaryOwner: '', owners: [] })
    ])
    const primaryOwner = normalizeJid(ownerData.primaryOwner)
    if (!primaryOwner) throw new Error('owner.json must contain a valid primaryOwner.')
    const owners = [...new Set((Array.isArray(ownerData.owners) ? ownerData.owners : [])
      .map(normalizeJid)
      .filter((jid) => jid && jid !== primaryOwner))]
    const prefix = isValidPrefix(settings.prefix) ? settings.prefix : '.'
    const mode = settings.mode === 'private' ? 'private' : 'public'

    return { prefix, mode, primaryOwner, owners }
  }

  async function saveSettings(state) {
    await saveJson(settingsPath, { prefix: state.prefix, mode: state.mode })
  }

  async function saveOwners(state) {
    await saveJson(ownersPath, {
      primaryOwner: state.primaryOwner,
      owners: [...new Set(state.owners.filter((jid) => jid !== state.primaryOwner))]
    })
  }

  return { load, saveSettings, saveOwners }
}

export function isValidPrefix(value) {
  return typeof value === 'string'
    && Array.from(value).length === 1
    && !/\s/u.test(value)
    && !/[\p{Extended_Pictographic}\uFE0F]/u.test(value)
}

export function isOwner(state, jid) {
  const normalized = normalizeJid(jid)
  return Boolean(normalized && (normalized === state.primaryOwner || state.owners.includes(normalized)))
}
