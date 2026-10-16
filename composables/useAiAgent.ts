import { useAiStore } from '~/stores/ai.store'
import type { AiActResponse, AiApplyResult, AiEntityRef } from '~/types/ai.types'
import { applyAiOperations } from '~/utils/ai/apply'
import {
    linksFromApplyResults,
    linksFromQuotedTitles,
    mergeAiLinks,
    stripPublicFallbackNotice,
    userFacingAiError,
} from '~/utils/ai/chat'
import { buildClientAiSnapshot } from '~/utils/ai/snapshot'
import { getBackendFetchOptions } from '~/utils/backend'

const BOARD_OPS = new Set([
  'createBranch',
  'updateBranch',
  'deleteBranch',
  'createMilestone',
  'updateMilestone',
  'deleteMilestone',
  'connectNodes',
  'disconnectNodes',
  'linkTask',
  'unlinkTask',
])

function getHttpStatus(error: unknown) {
  if (typeof error !== 'object' || error === null) return 0
  const candidate = error as {
    statusCode?: unknown
    status?: unknown
    response?: { status?: unknown }
  }
  return Number(
    candidate.statusCode || candidate.status || candidate.response?.status || 0
  )
}

export function useAiAgent() {
  const tasksStore = useTasksStore()
  const branchesStore = useBranchesStore()
  const tagsStore = useTagsStore()
  const rewardsStore = useRewardsStore()
  const settingsStore = useSettingsStore()
  const userStore = useUserStore()
  const uiStore = useUIStore()
  const aiStore = useAiStore()
  const pending = computed(() => aiStore.pending)
  const status = computed(() => aiStore.status)
  const lastResults = ref<AiApplyResult[]>([])
  const liveRequest = ref('')
  const liveError = ref('')

  function collectSnapshot() {
    const board = branchesStore.getActiveBoard()
    return buildClientAiSnapshot({
      tasks: tasksStore.tasks as unknown as Array<Record<string, unknown>>,
      deletedTasks: tasksStore.deletedTasks as unknown as Array<Record<string, unknown>>,
      branches: branchesStore.branches as unknown as Array<Record<string, unknown>>,
      edges: branchesStore.edges as unknown as Array<Record<string, unknown>>,
      tags: tagsStore.tags as unknown as Array<Record<string, unknown>>,
      rewards: rewardsStore.rewards as unknown as Array<Record<string, unknown>>,
      progress: {
        name: userStore.profile.name,
        bio: userStore.profile.bio,
        level: userStore.level,
        league: userStore.league,
        leaguePoints: userStore.leaguePoints,
      },
      settings: {
        themeMode: settingsStore.themeMode,
        accentColor: settingsStore.accentColor,
        uiDensity: settingsStore.uiDensity,
        animationsEnabled: settingsStore.animationsEnabled,
        soundEnabled: settingsStore.soundEnabled,
        hapticsEnabled: settingsStore.hapticsEnabled,
        notificationsEnabled: settingsStore.notificationsEnabled,
        showTopStats: settingsStore.showTopStats,
        showSettingsStats: settingsStore.showSettingsStats,
        boardLayoutDensity: settingsStore.boardLayoutDensity,
        boardColumns: settingsStore.boardColumns,
        boardShowNodeTypes: settingsStore.boardShowNodeTypes,
      },
      memory: aiStore.memory,
      board: board
        ? {
            id: board.id,
            name: board.name,
            shared: Boolean(board.shared),
            role: board.role,
            writable: !board.shared || board.role === 'owner',
          }
        : undefined,
      boards: branchesStore.boards.map((item) => ({
        id: item.id,
        name: item.name,
        icon: item.icon,
        markerColor: item.markerColor,
        shared: Boolean(item.shared),
        role: item.role,
        writable: !item.shared || item.role === 'owner' || item.role === 'editor',
        branchCount: item.branches?.length || 0,
      })),
    })
  }

  function extraTitleLinks(message: string): AiEntityRef[] {
    return linksFromQuotedTitles(message, {
      tasks: tasksStore.tasks.map((task) => ({ id: task.id, title: task.title })),
      branches: branchesStore.branches.map((branch) => ({
        id: branch.id,
        displayName: branch.displayName,
        milestones: (branch.milestones || []).map((milestone) => ({
          id: milestone.id,
          name: milestone.name,
        })),
      })),
    })
  }

  async function ask(request: string): Promise<boolean> {
    const text = request.trim()
    if (text.length < 2 || aiStore.pending) return false

    aiStore.ensureActiveChat()
    aiStore.setPending(true)
    aiStore.setStatus('thinking')
    lastResults.value = []
    liveRequest.value = text
    liveError.value = ''
    try {
      const snapshot = collectSnapshot()
      const backendUrl = '/api/ai/act' as string
      const payload = (await ($fetch as any)(backendUrl, {
        method: 'POST',
        ...getBackendFetchOptions(),
        body: {
          request: text,
          context: snapshot,
        },
      })) as AiActResponse
      aiStore.setStatus('applying')
      let results: AiApplyResult[] = []
      try {
        results = applyAiOperations(payload.operations)
      } catch {
        results = []
      }
      lastResults.value = results
      const applied = results.filter((item) => item.ok).map((item) => item.detail)
      const message = stripPublicFallbackNotice(payload.message)
      aiStore.remember({
        at: Date.now(),
        request: text,
        message,
        applied,
        links: mergeAiLinks(linksFromApplyResults(results), extraTitleLinks(message)),
      })
      if (results.some((item) => item.ok && BOARD_OPS.has(item.op))) {
        uiStore.setActiveNav('board')
      }
      liveRequest.value = ''
      return true
    } catch (err) {
      liveError.value = userFacingAiError(getHttpStatus(err))
      return false
    } finally {
      aiStore.setPending(false)
    }
  }

  return {
    pending,
    status,
    lastResults,
    liveRequest,
    liveError,
    lastMessage: computed(() => aiStore.lastMessage),
    memory: computed(() => aiStore.memory),
    chats: computed(() => aiStore.chats),
    activeChatId: computed(() => aiStore.activeChatId),
    createChat: () => aiStore.createChat(),
    selectChat: (id: string) => aiStore.selectChat(id),
    deleteChat: (id: string) => aiStore.deleteChat(id),
    ask,
  }
}
