import { createHmac, timingSafeEqual } from 'node:crypto'
import { readTimiPolzaMediaConfig, TIMI_POLZA_BASE_URL } from './aiConfig'

export const MAX_TIMI_SPEECH_TEXT = 1600
export const MAX_TIMI_SPEECH_AUDIO = 2_500_000
const maxPayload = MAX_TIMI_SPEECH_AUDIO * 1.5 + 320_000
const grantTtlMs = 180_000

export function readTimiSpeechConfig() {
  const requested = process.env.TIMI_TTS_PROVIDER?.trim()
  const customKey = process.env.TIMI_MINIMAX_API_KEY?.trim() || process.env.MINIMAX_API_KEY?.trim()
  const customVoice = process.env.TIMI_MINIMAX_VOICE_ID?.trim()
  const polza = readTimiPolzaMediaConfig()
  const provider = requested || (customKey || customVoice ? 'minimax' : polza ? 'polza' : 'minimax')
  if (provider === 'minimax') {
    if (!customKey || !customVoice || !/^[a-zA-Z0-9_-]{8,100}$/u.test(customVoice)) return null
    return { provider, key: customKey, voiceId: customVoice, model: 'speech-2.8-turbo' } as const
  }
  if (provider === 'polza') {
    // A fixed synthetic voice and speaking style, not a cloned or exclusive voice.
    const voiceId = process.env.TIMI_POLZA_VOICE?.trim() || 'alloy'
    const key = process.env.TIMI_POLZA_TTS_API_KEY?.trim() || polza?.apiKey
    if (!key || !['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer', 'verse', 'marin', 'cedar'].includes(voiceId)) return null
    return { provider, key, voiceId, model: 'openai/gpt-4o-mini-tts' } as const
  }
  if (provider !== 'elevenlabs') return null
  const key = process.env.TIMI_ELEVENLABS_API_KEY?.trim() || process.env.ELEVENLABS_API_KEY?.trim()
  const voiceId = process.env.TIMI_ELEVENLABS_VOICE_ID?.trim()
  if (!key || !voiceId || !/^[a-zA-Z0-9_-]{10,80}$/u.test(voiceId)) return null
  return { provider, key, voiceId, model: 'eleven_v4', zeroRetention: process.env.TIMI_ELEVENLABS_ZERO_RETENTION === 'true' } as const
}

function voiceSecret() {
  const secret = useRuntimeConfig().authSessionSecret?.trim()
  return secret && secret.length >= 32 ? secret : null
}

function signature(secret: string, owner: string, expiry: number, text: string, profile: string) {
  return createHmac('sha256', secret).update(JSON.stringify(['cof-timi-speech-v1', owner, expiry, text, profile])).digest()
}

export function prepareSpeechCopy(message: string, question?: string | null) {
  const copy = [message.trim(), question?.trim()].filter(Boolean).join(' ')
    .replace(/[\x60]{3}[\s\S]*?[\x60]{3}/gu, ' ')
    .replace(/\[([^\]\n]+)\]\(https?:\/\/[^\s)]+\)/gu, '$1')
    .replace(/https?:\/\/\S+/gu, ' ')
    .replace(/(?:^|\s)[#*•]+(?=\s|$)/gu, ' ')
    .replace(/[*_~\x60]/gu, '')
    .replace(/\s+/gu, ' ').trim()
  if (copy.length <= MAX_TIMI_SPEECH_TEXT) return copy
  const head = copy.slice(0, MAX_TIMI_SPEECH_TEXT)
  const cut = Math.max(head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! '))
  return cut > MAX_TIMI_SPEECH_TEXT / 2 ? head.slice(0, cut + 1) : head.slice(0, head.lastIndexOf(' ') > 0 ? head.lastIndexOf(' ') : head.length)
}

export function issueTimiSpeech(owner: string, message: string, question?: string | null, now = Date.now()) {
  const text = prepareSpeechCopy(message, question)
  const secret = voiceSecret()
  const config = readTimiSpeechConfig()
  if (!text || !secret || !config) return null
  const expiry = now + grantTtlMs
  return { text, grant: String(expiry) + '.' + signature(secret, owner, expiry, text, config.provider + ':' + config.voiceId).toString('base64url') }
}

export function verifyTimiSpeech(owner: string, text: unknown, grant: unknown, now = Date.now()): text is string {
  const secret = voiceSecret()
  const config = readTimiSpeechConfig()
  if (!secret || !config || typeof text !== 'string' || !text || text.length > MAX_TIMI_SPEECH_TEXT || typeof grant !== 'string') return false
  const match = /^(\d{10,15})\.([a-zA-Z0-9_-]{43})$/u.exec(grant)
  if (!match) return false
  const expiry = Number(match[1])
  if (expiry < now || expiry > now + grantTtlMs) return false
  return timingSafeEqual(signature(secret, owner, expiry, text, config.provider + ':' + config.voiceId), Buffer.from(match[2]!, 'base64url'))
}

function audioIsMp3(input: unknown): input is string {
  if (typeof input !== 'string' || input.length < 16 || input.length > MAX_TIMI_SPEECH_AUDIO ||
    input.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/u.test(input)) return false
  const head = Buffer.from(input.slice(0, 16), 'base64')
  return head.toString('ascii', 0, 3) === 'ID3' || (head[0] === 255 && (head[1]! & 224) === 224)
}

export function speechWordCues(source: unknown) {
  if (!source || typeof source !== 'object') return []
  const { characters, character_start_times_seconds: starts } = source as Record<string, unknown>
  if (!Array.isArray(characters) || !Array.isArray(starts) || characters.length !== starts.length || starts.length > 6000) return []
  const cues: { at: number; strength: number }[] = []
  let at: number | null = null
  let letters = 0
  let last = -1
  const flush = () => {
    if (at !== null && letters > 0 && at >= last && cues.length < 420) {
      cues.push({ at, strength: Math.min(1, 0.39 + 0.049 * letters) })
      last = at
    }
    at = null
    letters = 0
  }
  for (let i = 0; i < characters.length; i++) {
    const symbol = characters[i]
    if (typeof symbol !== 'string' || !/^[\p{L}\p{M}\p{N}'’-]{1,6}$/u.test(symbol)) { flush(); continue }
    const start = starts[i]
    if (at === null && typeof start === 'number' && Number.isFinite(start) && start >= 0 && start <= 200) at = start
    letters += symbol.length
  }
  flush()
  return cues
}

async function boundedResponse(response: Response) {
  if (!response.ok || Number(response.headers.get('content-length') ?? 0) > maxPayload) throw new Error('Voice unavailable')
  const reader = response.body?.getReader()
  if (!reader) throw new Error('Audio unavailable')
  const chunks: Buffer[] = []
  let size = 0
  try {
    for (;;) {
      const row = await reader.read()
      if (row.done) break
      size += row.value.byteLength
      if (size > maxPayload) { void reader.cancel().catch(() => undefined); throw new Error('Audio limit exceeded') }
      chunks.push(Buffer.from(row.value))
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>
  } finally { reader.releaseLock() }
}

export async function synthesizeTimiSpeech(config: NonNullable<ReturnType<typeof readTimiSpeechConfig>>, text: string) {
  if (config.provider === 'minimax') return synthesizeMiniMax(config, text)
  if (config.provider === 'polza') return synthesizePolza(config, text)
  const url = new URL('https://api.elevenlabs.io/v1/text-to-speech/' + encodeURIComponent(config.voiceId) + '/with-timestamps')
  url.searchParams.set('output_format', 'mp3_22050_64')
  if (config.zeroRetention) url.searchParams.set('enable_logging', 'false')
  const abort = new AbortController()
  const timeout = setTimeout(() => abort.abort(), 20_000)
  try {
    const response = await fetch(url.href, {
      method: 'POST', redirect: 'error', signal: abort.signal,
      headers: { 'xi-api-key': config.key, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ text, model_id: config.model, ...(/[А-Яа-яЁё]/u.test(text) ? { language_code: 'ru' } : {}) }),
    })
    const data = await boundedResponse(response)
    if (!data || !audioIsMp3(data.audio_base64)) throw new Error('Invalid audio')
    return { audio: data.audio_base64, cues: speechWordCues(data.normalized_alignment ?? data.alignment) }
  } finally { clearTimeout(timeout) }
}

async function synthesizePolza(config: Extract<NonNullable<ReturnType<typeof readTimiSpeechConfig>>, { provider: 'polza' }>, text: string) {
  const abort = new AbortController()
  const timeout = setTimeout(() => abort.abort(), 20_000)
  const maxBytes = Math.floor(MAX_TIMI_SPEECH_AUDIO * 3 / 4)
  try {
    const response = await fetch(TIMI_POLZA_BASE_URL + '/audio/speech', {
      method: 'POST', redirect: 'error', signal: abort.signal,
      headers: { authorization: 'Bearer ' + config.key, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({
        model: config.model, input: text, voice: config.voiceId, response_format: 'mp3',
        instructions: 'Speak in the language of the input. Sound warm, attentive and calm, like a helpful personal guide. Use a conversational pace and natural pauses, not an exaggerated advertising voice.',
      }),
    })
    if (!response.ok || Number(response.headers.get('content-length') ?? 0) > maxBytes) throw new Error('Voice unavailable')
    const reader = response.body?.getReader()
    if (!reader) throw new Error('Audio unavailable')
    const chunks: Buffer[] = []
    let size = 0
    try {
      for (;;) {
        const row = await reader.read()
        if (row.done) break
        size += row.value.byteLength
        if (size > maxBytes) { void reader.cancel().catch(() => undefined); throw new Error('Audio limit exceeded') }
        chunks.push(Buffer.from(row.value))
      }
    } finally { reader.releaseLock() }
    const audio = Buffer.concat(chunks).toString('base64')
    if (!audioIsMp3(audio)) throw new Error('Invalid Polza audio')
    return { audio, cues: [] }
  } finally { clearTimeout(timeout) }
}

async function synthesizeMiniMax(config: Extract<NonNullable<ReturnType<typeof readTimiSpeechConfig>>, { provider: 'minimax' }>, text: string) {
  const abort = new AbortController()
  const timeout = setTimeout(() => abort.abort(), 20_000)
  try {
    const response = await fetch('https://api.minimax.io/v1/t2a_v2', {
      method: 'POST', redirect: 'error', signal: abort.signal,
      headers: { authorization: 'Bearer ' + config.key, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        text, model: config.model, stream: false, output_format: 'hex',
        language_boost: /[А-Яа-яЁё]/u.test(text) ? 'Russian' : 'auto',
        voice_setting: { voice_id: config.voiceId, speed: 0.96, vol: 1, pitch: 0 },
        audio_setting: { sample_rate: 24000, bitrate: 64000, format: 'mp3', channel: 1 },
      }),
    })
    const payload = await boundedResponse(response) as { base_resp?: { status_code?: number }; data?: { audio?: unknown } }
    const hex = payload?.data?.audio
    if (payload?.base_resp?.status_code !== 0 || typeof hex !== 'string' || hex.length % 2 !== 0 ||
      hex.length > MAX_TIMI_SPEECH_AUDIO * 1.5 || !/^[0-9a-f]+$/iu.test(hex)) throw new Error('Invalid MiniMax audio')
    const audio = Buffer.from(hex, 'hex').toString('base64')
    if (!audioIsMp3(audio)) throw new Error('Invalid MiniMax audio')
    return { audio, cues: [] }
  } finally { clearTimeout(timeout) }
}
