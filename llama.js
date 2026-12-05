import {
  LLAMA_ENDPOINT,
  MAX_PROMPT_LENGTH,
  MAX_REPLY_LENGTH,
  REQUEST_TIMEOUT_MS
} from './config.js'

const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}\uFE0F\u200D\u20E3]/gu

export function removeEmoji(value) {
  return String(value ?? '').replace(EMOJI, '').replace(/[ \t]{2,}/g, ' ').trim()
}

export async function askLlama(prompt, fetchImpl = fetch) {
  const question = String(prompt ?? '').trim()
  if (!question) throw new Error('Enter a message after .llama.')
  if (question.length > MAX_PROMPT_LENGTH) throw new Error(`Messages must be ${MAX_PROMPT_LENGTH} characters or fewer.`)

  const url = new URL(LLAMA_ENDPOINT)
  url.searchParams.set('q', question)

  let response
  try {
    response = await fetchImpl(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
  } catch {
    throw new Error('The Llama service is unavailable. Try again later.')
  }

  if (!response.ok) throw new Error('The Llama service is unavailable. Try again later.')

  let data
  try {
    data = await response.json()
  } catch {
    throw new Error('The Llama service returned an invalid response.')
  }

  if (data?.ok !== true || typeof data.reply !== 'string') {
    throw new Error('The Llama service returned an invalid response.')
  }

  const reply = removeEmoji(data.reply).slice(0, MAX_REPLY_LENGTH)
  if (!reply) throw new Error('The Llama service returned an empty response.')
  return reply
}
