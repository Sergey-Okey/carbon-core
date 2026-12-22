import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TimiResponseText from '~/components/ai/TimiResponseText.vue'
import TimiSources from '~/components/ai/TimiSources.vue'

describe('Timi rich visual answers', () => {
  const sources = [{ title: 'Документ', url: 'https://example.test/article', imageUrl: 'https://example.test/image.png' }]

  it('renders only the semantic blocks used by the answer, including a verified link', () => {
    const wrapper = mount(TimiResponseText, { props: {
      text: 'Привет 😊\n\n## Что важно\n**Вывод** и *пояснение*.\n\n- Первый\n- Второй\n\n> [!TIP] Подсказка\n> [Документ](https://example.test/article) и [выдумка](https://not-verified.test/)\n\n<img src=x onerror=alert(1)>',
      sources,
    } })
    expect(wrapper.find('h3').text()).toBe('Что важно')
    expect(wrapper.find('ul').findAll('li')).toHaveLength(2)
    expect(wrapper.find('[data-tone="TIP"]').text()).toContain('Подсказка')
    expect(wrapper.find('[data-tone="TIP"] svg').exists()).toBe(true)
    expect(wrapper.get('a').attributes('href')).toBe(sources[0].url)
    expect(wrapper.get('a').attributes('rel')).toBe('noopener noreferrer')
    expect(wrapper.findAll('a')).toHaveLength(1)
    expect(wrapper.text()).toContain('выдумка')
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.text()).toContain('<img src=x onerror=alert(1)>')
    wrapper.unmount()
  })

  it('keeps ordinary dialogue as one paragraph without decorative callouts', () => {
    const wrapper = mount(TimiResponseText, { props: { text: 'Да, понял тебя 🙂' } })
    expect(wrapper.findAll('p')).toHaveLength(1)
    expect(wrapper.find('aside').exists()).toBe(false)
    expect(wrapper.find('svg').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows verified source cards and image links without loading remote pictures', () => {
    const wrapper = mount(TimiSources, { props: { items: [
      ...sources, { title: 'Недопустимый адрес', url: 'javascript:alert(1)' },
    ] } })
    expect(wrapper.text()).toContain('example.test')
    expect(wrapper.text()).not.toContain('Недопустимый адрес')
    expect(wrapper.findAll('a').map(link => link.attributes('href'))).toEqual([sources[0].url, sources[0].imageUrl])
    expect(wrapper.find('img').exists()).toBe(false)
    wrapper.unmount()
  })
})
