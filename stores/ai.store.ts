import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { v4 as uuidv4 } from 'uuid'
import { accessAwareStorage } from '~/utils/accessStorage'
import type { AiChat, AiMemoryEntry } from '~/types/ai.types'

const MEMORY_MAX = 40
const CHATS_MAX = 24

function blankChat(title = 'Новый чат'): AiChat {
  return {
    id: uuidv4(),
    title,
    updatedAt: Date.now(),
    memory: [],
  }
}

function titleFromRequest(request: string) {
  const clean = request.replace(/\s+/g, ' ').trim()
  if (!clean) return 'Новый чат'
  return clean.length > 42 ? `${clean.slice(0, 41)}...` : clean
}

export const useAiStore = defineStore(
  'ai',
  () => {
    const chats = ref<AiChat[]>([])
    const activeChatId = ref('')
    const pending = ref(false)
    const status = ref<'idle' | 'thinking' | 'applying'>('idle')

    function ensureActiveChat() {
      if (!chats.value.length) {
        const chat = blankChat()
        chats.value = [chat]
        activeChatId.value = chat.id
        return chat
      }
      let chat = chats.value.find((item) => item.id === activeChatId.value)
      if (!chat) {
        chat = chats.value[0]
        activeChatId.value = chat.id
      }
      return chat
    }

    const activeChat = computed(
      () =>
        chats.value.find((item) => item.id === activeChatId.value) ||
        chats.value[0] ||
        null
    )
    const memory = computed(() => activeChat.value?.memory || [])
    const lastMessage = computed(() => memory.value[0]?.message || '')

    function setPending(value: boolean) {
      pending.value = value
      if (!value) status.value = 'idle'
    }

    function setStatus(value: 'idle' | 'thinking' | 'applying') {
      status.value = value
    }

    function createChat() {
      const chat = blankChat()
      chats.value = [chat, ...chats.value].slice(0, CHATS_MAX)
      activeChatId.value = chat.id
      return chat
    }

    function selectChat(chatId: string) {
      if (!chats.value.some((item) => item.id === chatId)) return
      activeChatId.value = chatId
    }

    function renameChat(chatId: string, title: string) {
      const chat = chats.value.find((item) => item.id === chatId)
      if (!chat) return
      const next = title.replace(/\s+/g, ' ').trim().slice(0, 48)
      if (!next) return
      chat.title = next
      chat.updatedAt = Date.now()
    }

    function deleteChat(chatId: string) {
      if (chats.value.length <= 1) {
        const chat = ensureActiveChat()
        chat.memory = []
        chat.title = 'Новый чат'
        chat.updatedAt = Date.now()
        return
      }
      chats.value = chats.value.filter((item) => item.id !== chatId)
      if (activeChatId.value === chatId) {
        activeChatId.value = chats.value[0]?.id || ''
      }
      ensureActiveChat()
    }

    function remember(entry: AiMemoryEntry) {
      const chat = ensureActiveChat()
      if (!chat.memory.length) {
        chat.title = titleFromRequest(entry.request)
      }
      chat.memory = [entry, ...chat.memory].slice(0, MEMORY_MAX)
      chat.updatedAt = Date.now()
      chats.value = [
        chat,
        ...chats.value.filter((item) => item.id !== chat.id),
      ].slice(0, CHATS_MAX)
    }

    function hydrateFromLegacy(legacyMemory: AiMemoryEntry[], legacyLast = '') {
      if (chats.value.length) return
      if (legacyMemory.length) {
        const chat = blankChat(titleFromRequest(legacyMemory[0]?.request || legacyLast || 'Чат'))
        chat.memory = legacyMemory.slice(0, MEMORY_MAX)
        chats.value = [chat]
        activeChatId.value = chat.id
        return
      }
      ensureActiveChat()
    }

    return {
      chats,
      activeChatId,
      pending,
      status,
      memory,
      lastMessage,
      activeChat,
      setPending,
      setStatus,
      createChat,
      selectChat,
      renameChat,
      deleteChat,
      remember,
      ensureActiveChat,
      hydrateFromLegacy,
    }
  },
  {
    persist: import.meta.client
      ? {
          key: 'carbon-ai',
          storage: accessAwareStorage,
          omit: ['pending', 'status'],
          afterHydrate: (ctx) => {
            const store = ctx.store as ReturnType<typeof useAiStore> & {
              memory?: AiMemoryEntry[]
              lastMessage?: string
            }
            const raw = ctx.store.$state as {
              chats?: AiChat[]
              memory?: AiMemoryEntry[]
              lastMessage?: string
              activeChatId?: string
            }
            if (!raw.chats?.length && Array.isArray(raw.memory) && raw.memory.length) {
              store.hydrateFromLegacy(raw.memory, raw.lastMessage || '')
            } else {
              store.ensureActiveChat()
            }
          },
        }
      : undefined,
  }
)
