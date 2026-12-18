import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { expect, it } from 'vitest'
import TagManager from '~/components/settings/TagManager.vue'
import { useTagsStore } from '~/stores/tags.store'

it('creates and renames tags without leaving the compact list or merging duplicates', async () => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const tags = useTagsStore()
  tags.addTag({ name: 'План', color: '#999999', branchId: '', order: 0 })
  const wrapper = mount(TagManager, {
    attachTo: document.body,
    global: { plugins: [pinia], stubs: { AppCustomColorPicker: true } },
  })
  const dialog = () => document.body.querySelector<HTMLFormElement>('form[role="dialog"]')!
  async function fillName(name: string) {
    const input = dialog().querySelector<HTMLInputElement>('input')!
    input.value = name
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
  }
  async function submit() {
    dialog().dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await flushPromises()
  }
  try {
    expect(wrapper.find('input').exists()).toBe(false)
    await wrapper.findAll('button').find(button => button.text().includes('Новый тег'))!.trigger('click')
    expect(dialog().textContent).toContain('Новый тег')
    await fillName('Разработка')
    await submit()
    expect(wrapper.text()).toContain('Разработка')
    await wrapper.get('button[aria-label="Редактировать тег «Разработка»"]').trigger('click')
    await fillName('План')
    expect(dialog().textContent).toContain('Тег с таким названием уже есть')
    await submit()
    expect(tags.tags).toHaveLength(2)
    await fillName('Дизайн')
    await submit()
    expect(wrapper.text()).toContain('Дизайн')
    expect(dialog()).toBeNull()
  } finally {
    wrapper.unmount()
  }
})
