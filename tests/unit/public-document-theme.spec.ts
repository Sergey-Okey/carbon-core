import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { expect, it } from 'vitest'
import PublicInfoPage from '~/components/base/PublicInfoPage.vue'
import { useSettingsStore } from '~/stores/settings.store'

it('uses the same theme control in the public document and preserves legal links', async () => {
  const root = document.documentElement
  const previousClass = root.getAttribute('class')
  const previousStyle = root.getAttribute('style')
  const previousSettings = localStorage.getItem('carbon-settings')
  const previousAppearance = localStorage.getItem('carbon-device-appearance')
  const pinia = createPinia()
  setActivePinia(pinia)
  const settings = useSettingsStore()
  const wrapper = mount(PublicInfoPage, {
    props: { eyebrow: 'Документ', title: 'Поддержка', lead: 'Помощь' },
    global: {
      plugins: [pinia],
      stubs: { NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' }, SocialLinks: true },
    },
  })
  try {
    await flushPromises()
    settings.setTheme('dark')
    await flushPromises()
    const toggle = wrapper.get('button[aria-label="Переключить на светлую тему"]')
    await toggle.trigger('click')
    expect(settings.theme).toBe('light')
    expect(root.classList.contains('light-theme')).toBe(true)
    await wrapper.get('button[aria-label="Переключить на тёмную тему"]').trigger('click')
    expect(settings.theme).toBe('dark')
    expect(root.classList.contains('light-theme')).toBe(false)
    expect(wrapper.findAll('.public-nav__links a').map(link => link.attributes('href'))).toEqual(['/roadmap', '/privacy', '/terms', '/support'])
  } finally {
    wrapper.unmount()
    if (previousClass === null) root.removeAttribute('class')
    else root.setAttribute('class', previousClass)
    if (previousStyle === null) root.removeAttribute('style')
    else root.setAttribute('style', previousStyle)
    for (const [key, previous] of [['carbon-settings', previousSettings], ['carbon-device-appearance', previousAppearance]] as const) {
      if (previous === null) localStorage.removeItem(key)
      else localStorage.setItem(key, previous)
    }
  }
})
