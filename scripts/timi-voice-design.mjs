import { mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const description = 'An original Russian-speaking character for a personal planning assistant. A warm, lightly textured mid-low adult voice, age-neutral. Native conversational Russian with clear stress and naturally linked words. Calm confidence, short natural pauses, never a radio announcer or sales voice. Gently encouraging without sounding sweet or theatrical. A small lift in energy for a concrete next step. Clean close-mic audio, no music and no imitation of any real person.'
const audition = 'Тебе не нужно делать всё сразу. Выбери один шаг на десять минут. В среду, двадцать третьего декабря, в девять пятнадцать я напомню записать ответ. Если сейчас застрял, давай разберёмся, что мешает начать.'
const [mode, arg] = process.argv.slice(2)
const api = 'https://api.elevenlabs.io/v1'
const availableKey = () => process.env.TIMI_ELEVENLABS_API_KEY?.trim() || process.env.ELEVENLABS_API_KEY?.trim()

async function post(path, body) {
  const key = availableKey()
  if (!key) throw new Error('В окружении не задан TIMI_ELEVENLABS_API_KEY. Запрос не отправлен.')
  const response = await fetch(api + path, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(90_000),
    headers: { 'xi-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error('ElevenLabs отклонил запрос (HTTP ' + response.status + ').')
  return response.json()
}

async function previewMiniMax(folderArg) {
  const key = process.env.TIMI_MINIMAX_API_KEY?.trim() || process.env.MINIMAX_API_KEY?.trim()
  if (!key) throw new Error('В окружении не задан TIMI_MINIMAX_API_KEY. Запрос не отправлен.')
  const folder = resolve(folderArg || join(tmpdir(), 'cof-timi-minimax-auditions-' + Date.now()))
  await mkdir(folder, { recursive: true })
  const entries = []
  const variants = ['Warm and even, no theatrical emphasis.', 'Slightly brighter and quicker, with friendly inflection.', 'A little lower, thoughtful and unhurried.']
  for (const [i, variant] of variants.entries()) {
    const response = await fetch('https://api.minimax.io/v1/voice_design', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(90_000),
      headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: description + ' ' + variant, preview_text: audition }),
    })
    if (!response.ok) throw new Error('MiniMax отклонил запрос (HTTP ' + response.status + ').')
    const result = await response.json()
    if (result?.base_resp?.status_code !== 0 || !/^[a-zA-Z0-9_-]{8,100}$/u.test(result?.voice_id || '') ||
      typeof result.trial_audio !== 'string' || result.trial_audio.length > 3_000_000 ||
      result.trial_audio.length % 2 !== 0 || !/^[0-9a-f]+$/iu.test(result.trial_audio)) throw new Error('MiniMax не вернул пригодный вариант.')
    const file = 'timi-minimax-' + (i + 1) + '.mp3'
    await writeFile(join(folder, file), Buffer.from(result.trial_audio, 'hex'), { flag: 'wx' })
    entries.push({ file, voiceId: result.voice_id })
    await writeFile(join(folder, 'voices.json'), JSON.stringify(entries, null, 2))
  }
  console.info('Варианты для прослушивания: ' + folder)
}

async function main() {
  if (!mode || mode === '--brief') {
    console.info(JSON.stringify({ character: 'Тими', model: 'eleven_ttv_v4', description, audition }, null, 2))
    return
  }
  if (mode === '--minimax-preview') { await previewMiniMax(arg); return }
  if (mode === '--preview') {
    const data = await post('/text-to-voice/design?output_format=mp3_22050_64', {
      model_id: 'eleven_ttv_v4', voice_description: description, text: audition, guidance_scale: 4.5, seed: 522742,
    })
    const previews = Array.isArray(data?.previews) ? data.previews.slice(0, 3) : []
    if (!previews.length || previews.some(p => typeof p?.audio_base_64 !== 'string' || typeof p.generated_voice_id !== 'string')) {
      throw new Error('ElevenLabs не вернул пригодные варианты.')
    }
    const folder = resolve(arg || join(tmpdir(), 'cof-timi-auditions-' + Date.now()))
    await mkdir(folder, { recursive: true })
    const entries = []
    for (const [index, item] of previews.entries()) {
      const file = 'timi-' + (index + 1) + '.mp3'
      await writeFile(join(folder, file), Buffer.from(item.audio_base_64, 'base64'), { flag: 'wx' })
      entries.push({ file, generatedVoiceId: item.generated_voice_id, duration: item.duration_secs })
    }
    await writeFile(join(folder, 'voices.json'), JSON.stringify(entries, null, 2), { flag: 'wx' })
    console.info('Варианты для прослушивания: ' + folder)
    return
  }
  if (mode === '--save') {
    if (!arg || !/^[a-zA-Z0-9_-]{10,100}$/u.test(arg)) throw new Error('Укажи generatedVoiceId выбранного варианта.')
    const data = await post('/text-to-voice', {
      voice_name: 'Тими · COF', voice_description: description, generated_voice_id: arg,
    })
    const id = typeof data?.voice_id === 'string' ? data.voice_id : ''
    if (!id) throw new Error('ElevenLabs не подтвердил сохранение голоса.')
    console.info('TIMI_ELEVENLABS_VOICE_ID=' + id)
    return
  }
  throw new Error('Используй --brief, --preview [каталог], --minimax-preview [каталог] или --save generatedVoiceId.')
}

main().catch(error => { console.error(error instanceof Error ? error.message : 'Операция не выполнена.'); process.exitCode = 1 })
