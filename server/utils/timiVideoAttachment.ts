import { execFile } from 'node:child_process'
import { statSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { promisify } from 'node:util'
import { AttachmentError } from './timiAttachmentStore'

const exec = promisify(execFile)
const MIN_DURATION = 0.1
let cachedDecoder: { key: string; until: number; ready: Promise<Executables | null> } | undefined
export const MAX_VIDEO_DURATION_SECONDS = 30 * 60
export const VIDEO_FRAME_COUNT = 4
type Executables = { ffmpeg: string; ffprobe: string }

export function videoExecutables(env = process.env): Executables | null {
  const ffmpeg = env.TIMI_FFMPEG_PATH
  const ffprobe = env.TIMI_FFPROBE_PATH
  if (!ffmpeg || !ffprobe || !isAbsolute(ffmpeg) || !isAbsolute(ffprobe)) return null
  try {
    if (!statSync(ffmpeg).isFile() || !statSync(ffprobe).isFile()) return null
    return { ffmpeg, ffprobe }
  } catch { return null }
}

export async function verifiedVideoExecutables() {
  const bins = videoExecutables()
  if (!bins) return null
  const key = bins.ffmpeg + '\n' + bins.ffprobe
  if (cachedDecoder && cachedDecoder.key === key && cachedDecoder.until > Date.now()) return cachedDecoder.ready
  const ready = Promise.all([bins.ffmpeg, bins.ffprobe].map(file =>
    exec(file, ['-version'], { shell: false, windowsHide: true, timeout: 2000, maxBuffer: 64_000 }),
  )).then(([ffmpeg, ffprobe]) =>
    ffmpeg.stdout.startsWith('ffmpeg version') && ffprobe.stdout.startsWith('ffprobe version') ? bins : null,
  ).catch(() => null)
  cachedDecoder = { key, until: Date.now() + 60_000, ready }
  return ready
}

export function videoDemuxer(mime: string) {
  return mime === 'video/webm' ? 'matroska' : 'mov'
}

function inputArguments(path: string, mime: string) {
  const format = videoDemuxer(mime)
  return ['-protocol_whitelist', 'file,pipe', '-f', format,
    ...(format === 'mov' ? ['-enable_drefs', '0'] : []), '-i', path]
}

type Command = (file: string, args: string[], maxBuffer: number, timeout: number) => Promise<Buffer>
const runCommand: Command = async (file, args, maxBuffer, timeout) => {
  const result = await exec(file, args, { encoding: 'buffer', shell: false, windowsHide: true, timeout, maxBuffer })
  return result.stdout
}

export function videoTimestamps(duration: number) {
  if (!Number.isFinite(duration) || duration < MIN_DURATION || duration > MAX_VIDEO_DURATION_SECONDS)
    throw new AttachmentError(415, 'Video duration must be between 0.1 seconds and 30 minutes')
  return Array.from({ length: VIDEO_FRAME_COUNT }, (_, index) => duration * (index + 0.5) / VIDEO_FRAME_COUNT)
}

export async function inspectVideoFrames(path: string, mime: string, bins: Executables, run: Command = runCommand) {
  try {
    const probe = await run(bins.ffprobe, ['-v', 'error', '-max_alloc', '67108864', ...inputArguments(path, mime),
      '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json'], 64 * 1024, 10_000)
    const metadata = JSON.parse(probe.toString('utf8')) as {
      format?: { duration?: string }; streams?: { codec_type?: string; width?: number; height?: number }[]
    }
    const video = metadata.streams?.find(s => s.codec_type === 'video')
    if (!video?.width || !video?.height || video.width * video.height > 16_777_216)
      throw new AttachmentError(415, 'Unsupported video dimensions')
    const duration = Number(metadata.format?.duration)
    const times = videoTimestamps(duration)
    const frames: { at: number; image: string }[] = []
    for (const at of times) {
      // Only the private server filename; no shell, user parameters, external protocols or audio.
      const bytes = await run(bins.ffmpeg, ['-nostdin', '-v', 'error', '-max_alloc', '67108864', '-threads', '1',
        '-ss', at.toFixed(3), ...inputArguments(path, mime), '-map', '0:v:0',
        '-an', '-sn', '-dn', '-vf', 'scale=640:640:force_original_aspect_ratio=decrease',
        '-frames:v', '1', '-threads', '1', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-q:v', '5', 'pipe:1'],
      400_000, 12_000)
      if (bytes.length > 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
        frames.push({ at, image: bytes.toString('base64') })
    }
    if (!frames.length) throw new AttachmentError(415, 'No readable video frames')
    return { duration, frames }
  } catch (error) {
    if (error instanceof AttachmentError) throw error
    throw new AttachmentError(415, 'Video could not be decoded')
  }
}