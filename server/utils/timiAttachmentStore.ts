import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, mkdtemp, open, readFile, readdir, rmdir, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MAX_TIMI_ATTACHMENT_BYTES, TIMI_ATTACHMENT_TTL_MS, TIMI_ATTACHMENT_CHUNK_BYTES, VIDEO_MAGIC_BYTES, textAttachmentSample, videoMagic, type attachmentMeta } from './timiAttachmentPolicy'

type Meta = NonNullable<ReturnType<typeof attachmentMeta>>
type Sample = ReturnType<ReturnType<typeof textAttachmentSample>['finish']>
type Row = Meta & { id: string; owner: string; path: string; expiresAt: number; state: 'uploading' | 'pending' | 'writing' | 'finalizing' | 'ready' | 'analyzing' | 'deleting'; offset?: number; sample?: Sample }
export class AttachmentError extends Error {
  constructor(public statusCode: number, message: string) { super(message) }
}
const fail = (status: number, message: string): never => { throw new AttachmentError(status, message) }

const TEMP_PREFIX = 'cof-timi-upload-'
const TEMP_MARKER = '.cof-timi-attachment-v1'
const STALE_GRACE_MS = 24 * 60 * 60_000
const UPLOAD_NAME = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i

async function makeAttachmentDirectory() {
  const root = await mkdtemp(join(tmpdir(), TEMP_PREFIX))
  try {
    await writeFile(join(root, TEMP_MARKER), 'cof-timi-attachment-v1', { flag: 'wx', mode: 0o600 })
    return root
  } catch (error) {
    // Only the newly made empty directory is ours to remove; fail closed if
    // marker creation left content or permissions changed. Never recurse.
    await rmdir(root).catch(() => {})
    throw error
  }
}

// Fail closed. Only clean directories created by this implementation, under
// the same OS identity, after a whole day of inactivity. Never follow symlinks,
// recurse or touch an unmarked directory. Windows lacks reliable uid/mode here.
async function sweepStaleAttachmentDirectories() {
  if (!process.getuid) return
  const uid = process.getuid()
  const base = tmpdir()
  const staleBefore = Date.now() - STALE_GRACE_MS
  for (const entry of (await readdir(base)).filter(name => name.startsWith(TEMP_PREFIX)).slice(0, 100)) {
    const dir = join(base, entry)
    try {
      const info = await lstat(dir)
      if (!info.isDirectory() || info.uid !== uid || (info.mode & 0o077) !== 0 || info.mtimeMs > staleBefore) continue
      const names = await readdir(dir)
      if (!names.includes(TEMP_MARKER) || names.length > 5 || names.some(name => name !== TEMP_MARKER && !UPLOAD_NAME.test(name))) continue
      const files = await Promise.all(names.map(async name => ({ name, stat: await lstat(join(dir, name)) })))
      if (files.some(file => !file.stat.isFile() || file.stat.uid !== uid || file.stat.nlink !== 1 || file.stat.mtimeMs > staleBefore)) continue
      const marker = files.find(file => file.name === TEMP_MARKER)
      if (marker?.stat.size !== Buffer.byteLength('cof-timi-attachment-v1') || await readFile(join(dir, TEMP_MARKER), 'utf8') !== 'cof-timi-attachment-v1') continue
      for (const { name } of files.filter(file => file.name !== TEMP_MARKER)) await unlink(join(dir, name))
      await unlink(join(dir, TEMP_MARKER))
      await rmdir(dir)
    } catch { /* Leave uncertain or changed files alone. */ }
  }
}
export class TimiAttachmentStore {
  private rows = new Map<string, Row>()
  private root?: Promise<string>

  constructor(private now: () => number = Date.now, private maxBytes = MAX_TIMI_ATTACHMENT_BYTES) {}

  private async directory() {
    const pending = this.root ??= makeAttachmentDirectory()
    try {
      return await pending
    } catch (error) {
      // A transient filesystem error must not poison future uploads. All
      // concurrent waiters share this attempt, and cannot clear a newer one.
      if (this.root === pending) this.root = undefined
      throw error
    }
  }

  private async remove(row: Row) {
    row.state = 'deleting'
    try {
      await unlink(row.path)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        // Keep the row inaccessible and make the next sweep retry removal.
        row.expiresAt = this.now()
        throw error
      }
    }
    this.rows.delete(row.id)
  }

  async sweep() {
    await Promise.allSettled([...this.rows.values()].filter(row =>
      row.state !== 'uploading' && row.state !== 'writing' && row.state !== 'finalizing' && row.state !== 'analyzing' && row.expiresAt <= this.now(),
    ).map(row => this.remove(row)))
  }

  async upload(owner: string, meta: Meta, stream: ReadableStream<Uint8Array>) {
    if (meta.size > this.maxBytes) fail(413, 'File exceeds 300 MB')
    await this.sweep()
    // Reserve capacity synchronously after the last await.
    if (this.rows.size >= 4 || [...this.rows.values()].filter(row => row.owner === owner).length >= 2)
      fail(429, 'Too many active attachments')
    const id = randomUUID()
    const root = await this.directory()
    // Re-check after directory creation, so concurrent requests cannot exceed limits.
    if (this.rows.size >= 4 || [...this.rows.values()].filter(row => row.owner === owner).length >= 2)
      fail(429, 'Too many active attachments')
    const row: Row = { ...meta, id, owner, path: join(root, id), expiresAt: this.now() + TIMI_ATTACHMENT_TTL_MS, state: 'uploading' }
    // Acquiring a locked/invalid reader may throw. No slot or path is
    // reserved until a reader exists; it cannot leave a permanent busy row.
    const reader = stream.getReader()
    this.rows.set(id, row)
    let file: Awaited<ReturnType<typeof open>> | undefined
    const sample = textAttachmentSample()
    let count = 0
    let magic = Buffer.alloc(0)
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; void reader.cancel().catch(() => {}) }, 180_000)
    timer.unref()
    try {
      file = await open(row.path, 'wx', 0o600)
      for (;;) {
        const part = await reader.read()
        if (part.done) break
        count += part.value.byteLength
        if (count > meta.size || count > this.maxBytes) fail(413, 'Attachment size mismatch')
        for (let offset = 0; offset < part.value.byteLength; offset += 64 * 1024) {
          const chunk = part.value.subarray(offset, offset + 64 * 1024)
          if (meta.kind === 'text') {
            try { sample.add(chunk) } catch { fail(415, 'Attachment is not valid UTF-8 text') }
          } else if (magic.length < VIDEO_MAGIC_BYTES) magic = Buffer.concat([magic, chunk.subarray(0, VIDEO_MAGIC_BYTES - magic.length)])
          let written = 0
          while (written < chunk.byteLength) {
            const result = await file.write(chunk, written, chunk.byteLength - written)
            if (!result.bytesWritten) fail(500, 'Attachment write failed')
            written += result.bytesWritten
          }
        }
      }
      if (timedOut) fail(408, 'Attachment upload timed out')
      if (count !== meta.size) fail(400, 'Attachment size mismatch')
      if (meta.kind === 'text') {
        try { row.sample = sample.finish() } catch { fail(415, 'Attachment is not valid UTF-8 text') }
      } else if (!videoMagic(meta.mimeType, magic)) fail(415, 'Invalid video container')
      await file.close()
      file = undefined
      row.state = 'ready'
      row.expiresAt = this.now() + TIMI_ATTACHMENT_TTL_MS
      return { id, name: row.name, mimeType: row.mimeType, kind: row.kind, size: row.size, expiresAt: new Date(row.expiresAt).toISOString() }
    } catch (error) {
      await file?.close().catch(() => {})
      await reader.cancel().catch(() => {})
      await this.remove(row).catch(() => {})
      throw error
    } finally { clearTimeout(timer); reader.releaseLock() }
  }

  async init(owner: string, meta: Meta) {
    if (meta.size > this.maxBytes) fail(413, 'File exceeds 300 MB')
    await this.sweep()
    const root = await this.directory()
    if (this.rows.size >= 4 || [...this.rows.values()].filter(row => row.owner === owner).length >= 2)
      fail(429, 'Too many active attachments')
    const id = randomUUID()
    const row: Row = { ...meta, id, owner, path: join(root, id), expiresAt: this.now() + TIMI_ATTACHMENT_TTL_MS, state: 'writing', offset: 0 }
    this.rows.set(id, row)
    try {
      const file = await open(row.path, 'wx', 0o600)
      await file.close()
      row.state = 'pending'
      return { ...this.receipt(row), offset: 0, chunkBytes: TIMI_ATTACHMENT_CHUNK_BYTES }
    } catch (error) { await this.remove(row).catch(() => {}); throw error }
  }

  private receipt(row: Row) {
    return { id: row.id, name: row.name, mimeType: row.mimeType, kind: row.kind, size: row.size, expiresAt: new Date(row.expiresAt).toISOString() }
  }

  status(owner: string, id: string) {
    const row = this.owned(owner, id)
    return { ...this.receipt(row), offset: row.offset ?? row.size, state: row.state, chunkBytes: TIMI_ATTACHMENT_CHUNK_BYTES }
  }

  async append(owner: string, id: string, offset: number, bytes: Uint8Array) {
    const row = this.owned(owner, id)
    if (row.state !== 'pending') fail(409, 'Attachment busy')
    const current = row.offset ?? 0
    if (!Number.isSafeInteger(offset) || offset < 0 || !bytes.byteLength || bytes.byteLength > TIMI_ATTACHMENT_CHUNK_BYTES)
      fail(400, 'Invalid chunk')
    if (offset > current || offset < current && offset + bytes.byteLength > current) fail(409, 'Attachment offset mismatch')
    if (offset + bytes.byteLength > row.size) fail(413, 'Attachment size mismatch')
    row.state = 'writing'
    let file: Awaited<ReturnType<typeof open>> | undefined
    try {
      file = await open(row.path, 'r+')
      if (offset < current) {
        const previous = Buffer.alloc(bytes.byteLength)
        const result = await file.read(previous, 0, previous.length, offset)
        if (result.bytesRead !== bytes.byteLength || !previous.equals(Buffer.from(bytes))) fail(409, 'Chunk differs from uploaded data')
      } else {
        try {
          let written = 0
          while (written < bytes.byteLength) {
            const result = await file.write(bytes, written, bytes.byteLength - written, offset + written)
            if (!result.bytesWritten) fail(500, 'Attachment write failed')
            written += result.bytesWritten
          }
          row.offset = offset + bytes.byteLength
        } catch (error) { await file.truncate(current); throw error }
      }
      row.expiresAt = this.now() + TIMI_ATTACHMENT_TTL_MS
      return { offset: row.offset ?? 0 }
    } finally { await file?.close().catch(() => {}); row.state = 'pending' }
  }

  async finalize(owner: string, id: string) {
    const row = this.owned(owner, id)
    if (row.state === 'ready') return this.receipt(row)
    if (row.state !== 'pending' || row.offset !== row.size) fail(409, 'Upload incomplete or busy')
    row.state = 'finalizing'
    const sample = textAttachmentSample()
    let magic = Buffer.alloc(0)
    try {
      let count = 0
      for await (const chunk of createReadStream(row.path, { highWaterMark: 64 * 1024 })) {
        count += chunk.byteLength
        if (count > row.size) fail(413, 'Attachment size mismatch')
        if (row.kind === 'text') {
          try { sample.add(chunk) } catch { fail(415, 'Attachment is not valid UTF-8 text') }
        } else if (magic.length < VIDEO_MAGIC_BYTES) magic = Buffer.concat([magic, chunk.subarray(0, VIDEO_MAGIC_BYTES - magic.length)])
      }
      if (count !== row.size) fail(400, 'Attachment size mismatch')
      if (row.kind === 'text') {
        try { row.sample = sample.finish() } catch { fail(415, 'Attachment is not valid UTF-8 text') }
      } else if (!videoMagic(row.mimeType, magic)) fail(415, 'Invalid video container')
      row.state = 'ready'
      row.expiresAt = this.now() + TIMI_ATTACHMENT_TTL_MS
      return this.receipt(row)
    } catch (error) { await this.remove(row).catch(() => {}); throw error }
  }
  private owned(owner: string, id: string): Row {
    const row = this.rows.get(id)
    if (!row || row.owner !== owner || row.expiresAt <= this.now()) return fail(404, 'Attachment not found')
    return row
  }

  async discard(owner: string, id: string) {
    const row = this.owned(owner, id)
    if (row.state !== 'ready' && row.state !== 'pending') fail(409, 'Attachment busy')
    await this.remove(row)
  }

  async analyze<T>(owner: string, id: string, run: (meta: Meta, sample: Sample | undefined, path: string) => Promise<T>) {
    const row = this.owned(owner, id)
    if (row.state !== 'ready') return fail(409, 'Attachment busy')
    row.state = 'analyzing'
    try {
      const result = await run(row, row.sample, row.path)
      try {
        await this.remove(row)
      } catch {
        // The analysis succeeded. Removal already made the row inaccessible
        // and due for sweep; a transient unlink must not discard the result.
        console.warn('[cof] attachment cleanup will retry')
      }
      return result
    } finally {
      if (row.state === 'analyzing') row.state = 'ready'
    }
  }
}

export const timiAttachmentStore = new TimiAttachmentStore()
void sweepStaleAttachmentDirectories().catch(() => {})
const sweepTimer = setInterval(() => { void timiAttachmentStore.sweep() }, 60_000)
sweepTimer.unref()
