const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1'])

/** Validate the local-only command without launching Nuxt or touching files. */
export function resolveDevOptions(args, env = {}) {
  let port, host
  let forceClean = env.COF_CLEAN === '1'
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--clean') {
      forceClean = true
    } else if (arg === '--host') {
      if (host !== undefined || !LOOPBACK.has(args[i + 1])) throw new Error('Development host must be loopback')
      host = args[++i]
    } else if (/^\d+$/.test(arg) && port === undefined && Number(arg) >= 1 && Number(arg) <= 65535) {
      port = String(Number(arg))
    } else {
      throw new Error('Invalid dev option: expected one port (1–65535), --host loopback or --clean')
    }
  }
  return { port: port ?? '3000', host: host ?? '127.0.0.1', forceClean }
}
