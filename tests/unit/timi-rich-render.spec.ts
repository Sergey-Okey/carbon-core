import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TimiResponseText from '~/components/ai/TimiResponseText.vue'
import TimiSources from '~/components/ai/TimiSources.vue'
import Search from 'lucide-vue-next/dist/esm/icons/search.js'
import BookOpenCheck from 'lucide-vue-next/dist/esm/icons/book-open-check.js'
import TimiMessage from '~/components/ai/TimiMessage.vue'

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

  it('shows compact numbered source footnotes and image links without loading remote pictures', () => {
    const wrapper = mount(TimiSources, { props: { items: [
      ...sources, { title: 'Недопустимый адрес', url: 'javascript:alert(1)' },
      { title: 'Небезопасный HTTP', url: 'http://example.test/a' },
      { title: 'Адрес с паролем', url: 'https://user:pass@example.test/a' },
    ] } })
    expect(wrapper.text()).toContain('[1] example.test')
    expect(wrapper.get('section').attributes('aria-label')).toBe('Источники')
    expect(wrapper.get('a').attributes('title')).toBe('Документ')
    expect(wrapper.get('a').attributes('aria-label')).toContain('Документ')
    expect(wrapper.get('a').attributes('rel')).toBe('noopener noreferrer')
    expect(wrapper.find('h4').exists()).toBe(false)
    expect(wrapper.find('svg').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Недопустимый адрес')
    expect(wrapper.findAll('a').map(link => link.attributes('href'))).toEqual([sources[0].url, sources[0].imageUrl])
    expect(wrapper.find('img').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('Timi regeneration and long response layout', () => {
  it('updates the visible stage icon and status in the same assistant message, then replaces it once', async () => {
    const wrapper = mount(TimiMessage, {
      props: { mobileWorkspace: true, message: { id: 'm', role: 'agent', text: 'Прежний текст' }, regenerating: true, progressLabel: 'Ищу информацию…', progressIcon: Search },
      global: { stubs: { TimiAvatar: true, TimiWidget: true } },
    })
    expect(wrapper.get('[role="status"]').text()).toBe('Ищу информацию…')
    const first = wrapper.get('[role="status"] svg').html()
    await wrapper.setProps({ progressLabel: 'Проверяю источники…', progressIcon: BookOpenCheck })
    expect(wrapper.get('[role="status"]').text()).toBe('Проверяю источники…')
    expect(wrapper.get('[role="status"] svg').html()).not.toBe(first)
    await wrapper.setProps({ regenerating: false, message: { id: 'm', role: 'agent', text: 'Новый ответ' } })
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    expect(wrapper.findAll('.timi-message__bubble')).toHaveLength(1)
    expect(wrapper.text()).toContain('Новый ответ')
    expect(wrapper.text()).not.toContain('Прежний текст')
    wrapper.unmount()
  })

  it('renders long unstructured text as separate readable paragraphs and safe code as preformatted text', () => {
    const text = 'Это длинное содержательное предложение. Оно объясняет смысл задачи. Следующее действие зависит от результата. '.repeat(12).trim()
    const wrapper = mount(TimiResponseText, { props: { text: text + '\n\n~~~html\n<img src=x>\n~~~' } })
    expect(wrapper.findAll('p').length).toBeGreaterThan(2)
    expect(wrapper.get('pre code').text()).toBe('<img src=x>')
    expect(wrapper.find('img').exists()).toBe(false)
    wrapper.unmount()
  })
})
