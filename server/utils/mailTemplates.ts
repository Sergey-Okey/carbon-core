// Письма о пароле: общая обвязка, чтобы текст и разметка не разъезжались.
// Разметка намеренно простая: инлайновые стили, одна кнопка и текстовый адрес
// ниже — почтовые клиенты вырезают <style> и часто ломают флексы.

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function shell(options: { title: string; body: string; footer?: string }): string {
  return [
    '<!doctype html><html lang="ru"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escapeHtml(options.title)}</title></head>`,
    '<body style="margin:0;padding:24px;background:#f4f5f7;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#16181d">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px">',
    '<tr><td style="padding:28px 28px 8px">',
    `<h1 style="margin:0 0 12px;font-size:20px;line-height:1.3">${escapeHtml(options.title)}</h1>`,
    '</td></tr>',
    `<tr><td style="padding:0 28px 8px;font-size:15px;line-height:1.6">${options.body}</td></tr>`,
    '<tr><td style="padding:8px 28px 28px;font-size:13px;line-height:1.6;color:#5b6270">',
    options.footer ?? 'Если письмо пришло по ошибке, просто проигнорируйте его.',
    '</td></tr>',
    '</table></body></html>',
  ].join('')
}

function button(url: string, label: string): string {
  const safe = escapeHtml(url)
  return [
    `<p style="margin:0 0 20px">`,
    `<a href="${safe}" style="display:inline-block;padding:12px 22px;border-radius:12px;background:#0b63d6;color:#ffffff;font-weight:600;text-decoration:none">${escapeHtml(label)}</a>`,
    `</p>`,
    `<p style="margin:0 0 6px;font-size:13px;color:#5b6270">Если кнопка не сработала, откройте ссылку в браузере:</p>`,
    `<p style="margin:0;font-size:13px;word-break:break-all"><a href="${safe}" style="color:#0b63d6">${safe}</a></p>`,
  ].join('')
}

export function passwordResetLetter(input: {
  name: string
  url: string
  minutes: number
}): string {
  const name = input.name.trim()
  const hi = name ? `${escapeHtml(name)}, здравствуйте.` : 'Здравствуйте.'
  return shell({
    title: 'Восстановление пароля',
    body: [
      `<p style="margin:0 0 14px">${hi}</p>`,
      '<p style="margin:0 0 20px">Вы запросили восстановление пароля в Core of Life. Нажмите кнопку — откроется форма, где вы зададите новый пароль.</p>',
      button(input.url, 'Задать новый пароль'),
      `<p style="margin:14px 0 0;font-size:13px;color:#5b6270">Ссылка действует ${input.minutes} минут и работает один раз.</p>`,
    ].join(''),
  })
}

export function passwordChangedLetter(input: { name: string; supportUrl: string }): string {
  const name = input.name.trim()
  const hi = name ? `${escapeHtml(name)}, здравствуйте.` : 'Здравствуйте.'
  return shell({
    title: 'Пароль изменён',
    body: [
      `<p style="margin:0 0 14px">${hi}</p>`,
      '<p style="margin:0 0 14px">Пароль от аккаунта Core of Life только что изменён. Все прежние сессии завершены — на других устройствах нужно войти заново.</p>',
      `<p style="margin:0 0 0">Если это были не вы, восстановите доступ через форму восстановления и напишите в поддержку: <a href="${escapeHtml(input.supportUrl)}" style="color:#0b63d6">${escapeHtml(input.supportUrl)}</a></p>`,
    ].join(''),
    footer: 'Это служебное письмо о безопасности аккаунта.',
  })
}