// Каналы COF Board: единственный источник ссылок для подвалов, плашки подписки
// и микроразметки. Иконки живут в компонентах — здесь только данные.
export type SocialChannelId = 'telegram' | 'instagram' | 'tiktok' | 'threads'

export type SocialChannel = {
  id: SocialChannelId
  /** Имя канала для скринридера: «Telegram», «Instagram» и так далее. */
  title: string
  handle: string
  url: string
}

export const SOCIAL_CHANNELS: SocialChannel[] = [
  { id: 'telegram', title: 'Telegram', handle: '@cof_board', url: 'https://t.me/cof_board' },
  { id: 'instagram', title: 'Instagram', handle: 'cof.board', url: 'https://www.instagram.com/cof.board/' },
  { id: 'tiktok', title: 'TikTok', handle: '@cof.board', url: 'https://www.tiktok.com/@cof.board' },
  { id: 'threads', title: 'Threads', handle: '@cof.board', url: 'https://www.threads.net/@cof.board' },
]

/** Плашка подписки показывает только два канала — их порядок задаётся здесь. */
export const SOCIAL_PROMPT_CHANNELS: SocialChannelId[] = ['telegram', 'instagram']

export function socialChannel(id: SocialChannelId): SocialChannel {
  const channel = SOCIAL_CHANNELS.find((item) => item.id === id)
  if (!channel) throw new Error(`Неизвестный канал соцсети: ${id}`)
  return channel
}

export function socialLinksFor(ids: SocialChannelId[]): SocialChannel[] {
  return ids.map(socialChannel)
}

/** Подпись ссылки для скринридера: «COF Board в Telegram». */
export function socialAriaLabel(channel: SocialChannel): string {
  return `COF Board в ${channel.title}`
}

export const SOCIAL_PROMPT_STORAGE_KEY = 'carbon-social-prompt-dismissed'
