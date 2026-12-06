import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SocialLinks from '~/components/base/SocialLinks.vue'
import { SOCIAL_CHANNELS } from '~/utils/socialLinks'

describe('SocialLinks', () => {
  it('показывает все каналы реестра и ни одного лишнего', () => {
    const wrapper = mount(SocialLinks)
    const links = wrapper.findAll('.social-links__link')

    expect(links).toHaveLength(SOCIAL_CHANNELS.length)
    expect(links.map((link) => link.attributes('href'))).toEqual(
      SOCIAL_CHANNELS.map((channel) => channel.url)
    )
  })

  it('называет каждую иконку для скринридера: без подписи иконка немая', () => {
    const wrapper = mount(SocialLinks)

    expect(wrapper.get('.social-links__link').attributes('aria-label')).toBe('COF Board в Telegram')
    expect(wrapper.get('nav').attributes('aria-label')).toBe('COF Board в соцсетях')
  })

  it('открывает соцсети в новой вкладке и не отдаёт им opener', () => {
    const wrapper = mount(SocialLinks)

    for (const link of wrapper.findAll('.social-links__link')) {
      expect(link.attributes('target')).toBe('_blank')
      expect(link.attributes('rel')).toBe('noopener noreferrer')
    }
  })

  it('рисует иконки как декорацию: смысл несёт ссылка', () => {
    const wrapper = mount(SocialLinks)
    const icon = wrapper.get('.social-links__link svg')

    expect(icon.attributes('aria-hidden')).toBe('true')
  })

  it('умеет показать подмножество каналов — для плашки подписки', () => {
    const wrapper = mount(SocialLinks, { props: { ids: ['telegram', 'instagram'] } })
    const links = wrapper.findAll('.social-links__link')

    expect(links).toHaveLength(2)
    expect(links[0]?.attributes('href')).toBe('https://t.me/cof_board')
    expect(links[1]?.attributes('href')).toBe('https://www.instagram.com/cof.board/')
  })

  it('компактный вариант пригодится подвалу документов', () => {
    const wrapper = mount(SocialLinks, { props: { compact: true } })

    expect(wrapper.get('nav').classes()).toContain('social-links--compact')
  })

  it('режим brand даёт залитые иконки и каналы в data-атрибуте', () => {
    const wrapper = mount(SocialLinks, {
      props: { tone: 'brand', ids: ['telegram', 'instagram'] },
    })

    expect(wrapper.get('nav').classes()).toContain('social-links--brand')

    const links = wrapper.findAll('.social-links__link')
    expect(links).toHaveLength(2)
    expect(links.map((link) => link.attributes('data-channel'))).toEqual([
      'telegram',
      'instagram',
    ])
  })

  it('по умолчанию режим не фирменный', () => {
    const wrapper = mount(SocialLinks)

    expect(wrapper.get('nav').classes()).not.toContain('social-links--brand')
  })
})
