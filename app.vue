<template>
  <AppLaunchScreen :ready="launchReady" :instant="isEntryRoute" :error="mobileStartupRequired && startupFailed" @retry="retryStartup" />
  <PageLoadingOverlay />
  <NuxtLayout v-if="!fatalError && (!mobileStartupRequired || workspaceReady)">
    <NuxtPage />
    <ConfirmDialog />
  </NuxtLayout>
  <CustomCursor />
</template>

<script setup lang="ts">
import { useDebounceFn } from "@vueuse/core";
import { timiSyncGate, type TimiSyncResult } from "~/shared/timiSyncGuard";
import { timiSyncFingerprintInput } from "~/shared/timiSyncFingerprint";
import { createWorkspaceCollapseGuard, workspaceBranchKey, type WorkspaceCollapse } from "~/utils/workspaceCollapseGuard";
import { getBackendFetchOptions, getBackendUrl } from "~/utils/backend";
import {
  buildCloudWorkspaceSnapshot,
  buildWorkspaceSnapshot,
  consumeBackupImportFlag,
  migrateLegacyCalendarEvents,
  saveAutoBackup,
} from "~/utils/backup";
import { browserLog } from "~/utils/browserLog";
import { seedDemoWorkspaceIfNeeded } from "~/utils/demoSeed";
import {
  emptyWorkspaceStores,
  persistWorkspaceStores,
} from "~/utils/emptyWorkspace";
import {
  consumeWelcomeRegistrationPending,
  WELCOME_INBOX_MESSAGE,
  WELCOME_INBOX_TITLE,
  WELCOME_TOAST_MESSAGE,
} from "~/utils/registrationWelcome";
import { recordMilestone } from "~/utils/onboardingFunnel";
import { getLocalDateKey } from "~/utils/analyticsMath";
import { LEGACY_APP_QUERY_KEYS } from "~/utils/appRoute";

const fatalError = useError()
const route = useRoute()
const initialPath = import.meta.client
  ? window.location.pathname + window.location.search + window.location.hash
  : ''
const initialMobileAppRoute = import.meta.client && window.innerWidth < 768 && (
  window.location.pathname === '/app' ||
  (window.location.pathname === '/' &&
    LEGACY_APP_QUERY_KEYS.some((key) =>
      new URLSearchParams(window.location.search).has(key)
    ))
)
const mobileStartupRequired = computed(() => initialMobileAppRoute && route.path === '/app')
const workspaceReady = ref(false)
const mobilePageReady = useState('mobile-launch-page-ready', () => false)
const startupFailed = ref(false)
const launchReady = computed(() =>
  !mobileStartupRequired.value || Boolean(fatalError.value) || (workspaceReady.value && mobilePageReady.value)
)
const isEntryRoute = computed(() => ['/', '/auth', '/register', '/roadmap', '/support', '/privacy', '/terms', '/subscription'].includes(route.path))

function retryStartup() {
  window.location.reload()
}

const PUBLIC_ROUTES = new Set(['/', '/roadmap', '/support', '/privacy', '/terms', '/subscription'])
const SITE_URL = 'https://cof-board.com'

useHead(() => ({
  link: PUBLIC_ROUTES.has(route.path)
    ? [{ rel: 'canonical', href: `${SITE_URL}${route.path}` }]
    : [],
}))

useHead({
  meta: [
    {
      name: 'yandex-verification',
      content: '14510841d1302b8d',
    },
  ],
  titleTemplate: (title) => {
    const fallback = 'COF Board — цели, задачи, привычки и календарь'
    if (!title) return fallback
    return /cof board|core of life/i.test(title) ? title : `${title} · COF Board`
  },
})

const tasksStore = useTasksStore();
const calendarEventsStore = useCalendarEventsStore();
const settingsStore = useSettingsStore();
const userStore = useUserStore();
const branchesStore = useBranchesStore();
const rewardsStore = useRewardsStore();
const tagsStore = useTagsStore();
const uiStore = useUIStore();
const authStore = useAuthStore();
const accessStore = useAccessStore();

if (import.meta.client) {
  watch(
    () => (route.path === '/app' || route.path === '/profile') &&
      (authStore.isAuthenticated || accessStore.isDemo),
    settingsStore.setWorkspaceAccentEnabled,
    { immediate: true, flush: 'sync' },
  )
}

const syncStatus = useSyncStatus();
const { confirm } = useConfirm();
const friendsApi = useFriends();
const sharedSync = useSharedBoardSync();
const syncEndpoint = getBackendUrl("/api/sync");
const backendFetch = $fetch as unknown as <T = unknown>(
  url: string,
  options?: Record<string, unknown>,
) => Promise<T>;
const syncUnsubscribers: Array<() => void> = [];
let dailyResetTimer: number | null = null;
let lastSyncedFingerprint = "";
let syncBackoffUntil = 0;
let syncInFlight = false;
let syncQueued = false;
let syncInterval: number | null = null;
let cloudRestoreAttempted = false;

const workspaceCollapseGuard = createWorkspaceCollapseGuard();
const CLOUD_SYNC_INTERVAL_MS = 1_000;

type SyncResponse = {
  user?: Partial<typeof userStore.$state>;
  tasks?: Partial<typeof tasksStore.$state>;
  calendarEvents?: Partial<typeof calendarEventsStore.$state>;
  branches?: Partial<typeof branchesStore.$state> & {
    boards?: typeof branchesStore.boards;
    activeBoardId?: string;
    branches?: typeof branchesStore.branches;
    edges?: typeof branchesStore.edges;
    lastTouchedBranchId?: string;
  };
  rewards?: Partial<typeof rewardsStore.$state>;
  tags?: Partial<typeof tagsStore.$state>;
  ui?: Partial<typeof uiStore.$state>;
  settings?: Partial<typeof settingsStore.$state>;
};

type SyncPushResult = {
  persisted?: boolean;
  reason?: string;
  state?: SyncResponse;
};

function canSyncToCloud() {
  return (
    !accessStore.isDemo &&
    authStore.isAuthenticated &&
    authStore.authMode !== "local"
  );
}

function workspaceLooksLikeDemo() {
  if (userStore.profile.email === "demo@coreoflife.app") return true;
  return branchesStore.branches.some((branch) => branch.id === "COF");
}

function syncLooksLikeDemo(data: SyncResponse) {
  const profile = data.user?.profile as { email?: string } | undefined;
  if (profile?.email === "demo@coreoflife.app") return true;
  return Boolean(
    data.branches?.branches?.some((branch) => branch.id === "COF"),
  );
}

function stripDemoWorkspaceIfPresent() {
  if (accessStore.isDemo || !workspaceLooksLikeDemo()) return false;
  emptyWorkspaceStores();
  persistWorkspaceStores();
  return true;
}


function applyCloudWorkspace(data: SyncResponse, expectedUserId: string): boolean {
  if (authStore.currentUser?.id !== expectedUserId) {
    browserLog.warn("sync", "Discarded workspace response after account changed");
    return false;
  }

  const skipDemoCloud = !accessStore.isDemo && syncLooksLikeDemo(data);
  if (!skipDemoCloud) {
    if (data.user) userStore.$patch(data.user);
    if (data.tasks) {
      tasksStore.$patch({ ...data.tasks, calendarEvents: [] });
      tasksStore.sanitizeLoadedTasks();
    }
    if (Array.isArray(data.calendarEvents?.events)) {
      calendarEventsStore.replaceEvents(data.calendarEvents.events);
    } else if (Array.isArray(data.tasks?.calendarEvents)) {
      calendarEventsStore.replaceEvents(data.tasks.calendarEvents);
    }
    if (data.branches) {
      branchesStore.replaceBoardsFromSync(
        Array.isArray(data.branches.boards) ? data.branches.boards : []
      )
      branchesStore.$patch({
        activeBoardId:
          typeof data.branches.activeBoardId === 'string'
            ? data.branches.activeBoardId
            : '',
        branches: Array.isArray(data.branches.branches)
          ? data.branches.branches
          : [],
        lastTouchedBranchId:
          typeof data.branches.lastTouchedBranchId === 'string'
            ? data.branches.lastTouchedBranchId
            : '',
      });
      if (Array.isArray(data.branches.edges)) {
        branchesStore.replaceEdges(
          data.branches.edges as Parameters<typeof branchesStore.replaceEdges>[0]
        );
      }
      branchesStore.hydrateBoardsAfterSync();
    }
    if (data.rewards) rewardsStore.$patch(data.rewards);
    if (data.tags) {
      tagsStore.$patch(data.tags);
      tagsStore.normalizeTags(tasksStore.tasks);
    }
  } else {
    
    
    emptyWorkspaceStores({ keepInbox: true });
    persistWorkspaceStores();
    browserLog.info("sync", "Ignored demo payload on a real account");
  }
  if (data.ui) uiStore.restoreState(data.ui);
  if (data.settings) {
    settingsStore.$patch(data.settings);
    settingsStore.applyRuntimeSettings();
  }
  stripDemoWorkspaceIfPresent();
  return true;
}

function notifyCloudStateRestored() {
  try {
    const { toast } = useNotification();
    toast({
      type: "info",
      message: "Локальных данных не было — подтянули состояние из облака.",
      duration: 7000,
    });
  } catch (error) {
    browserLog.warn("sync", "Cloud restore toast failed", {
      error: String(error),
    });
  }
}


function restoreCloudStateAfterBlock(
  state: SyncResponse,
  expectedUserId: string,
): boolean {
  const tasksBefore = tasksStore.tasks.length;
  const eventsBefore = calendarEventsStore.events.length;
  const sentFingerprintLength = workspaceFingerprint(
    buildCloudWorkspaceSnapshot(),
  ).length;
  const cloudBeforeApply = JSON.parse(JSON.stringify(state));
  if (!applyCloudWorkspace(state, expectedUserId)) return false;
  persistWorkspaceStores();
  const restoredFingerprint = workspaceFingerprint(buildCloudWorkspaceSnapshot());
  if (restoredFingerprint) lastSyncedFingerprint = restoredFingerprint;
  rememberCloudBaseline(cloudBeforeApply, expectedUserId);
  browserLog.warn("sync", "Empty workspace blocked by cloud, restored cloud state", {
    tasks: tasksStore.tasks.length,
    tasksBefore,
    events: calendarEventsStore.events.length,
    eventsBefore,
    tags: tagsStore.tags.length,
    branches: branchesStore.branches.length,
    sentFingerprintLength,
    restoredFingerprintLength: restoredFingerprint.length,
    stateIsEmpty:
      !state.tasks && !state.calendarEvents && !state.branches && !state.tags,
  });
  notifyCloudStateRestored();
  return true;
}


function rememberCloudBaseline(workspace: unknown, owner: string) {
  workspaceCollapseGuard.reset(owner, workspace);
}

async function handleCollapseRestore() {
  try {
    const restoreUserId = authStore.currentUser?.id
    if (
      !restoreUserId ||
      !(await authStore.verifySessionIdentity(restoreUserId))
    ) {
      return
    }

    const result = await backendFetch<{
      workspace: SyncResponse;
      exportedAt?: string;
    }>(getBackendUrl("/api/backup/restore"), {
      method: "POST",
      ...getBackendFetchOptions(),
      body: {},
    });
    if (!result?.workspace) throw new Error("Backup restore returned no workspace");
    if (!(await authStore.verifySessionIdentity(restoreUserId))) {
      throw new Error("Cloud session changed during backup restore");
    }
    const cloudBeforeApply = JSON.parse(JSON.stringify(result.workspace));
    if (!applyCloudWorkspace(result.workspace, restoreUserId)) {
      throw new Error("Cloud account changed during backup restore");
    }
    persistWorkspaceStores();
    rememberCloudBaseline(cloudBeforeApply, restoreUserId);
    const restoredFingerprint = workspaceFingerprint(buildCloudWorkspaceSnapshot());
    if (restoredFingerprint) lastSyncedFingerprint = restoredFingerprint;
    browserLog.info("sync", "Collapsed workspace restored from server backup", {
      tasks: tasksStore.tasks.length,
    });
    
    
    window.location.reload();
  } catch (error) {
    browserLog.error("sync", "Collapsed workspace restore failed", {
      error: String(error),
    });
    try {
      const { toast } = useNotification();
      toast({
        type: "error",
        message: "Не удалось вернуть копию — попробуйте ещё раз из настроек.",
        duration: 7000,
      });
    } catch (notifyError) {
      browserLog.warn("sync", "Collapse restore toast failed", {
        error: String(notifyError),
      });
    }
  }
}

function notifyWorkspaceCollapse({ before, current, kind }: WorkspaceCollapse) {
  const message = {
    tasks: `Задач стало ${current.tasks} вместо ${before.tasks}.`,
    events: `Событий стало ${current.events} вместо ${before.events}.`,
    branches: `Веток стало ${current.branches} вместо ${before.branches}.`,
  }[kind];
  const detail =
    "Облачная копия схлопнулась вместе с локальной. Если это не задумано, верните данные из последней копии.";
  browserLog.warn("sync", "Workspace collapsed before push", {
    tasks: current.tasks,
    events: current.events,
    branches: current.branches,
    baselineTasks: before.tasks,
    baselineEvents: before.events,
    baselineBranches: before.branches,
  });
  try {
    const { push, toast } = useNotification();
    push({
      type: "warning",
      category: "system",
      important: true,
      toast: false,
      title: "Данных стало заметно меньше",
      message,
      detail,
    });
    toast({
      type: "warning",
      message: `Данных стало заметно меньше. ${message}`,
      duration: 9000,
      action: { label: "Вернуть из бэкапа", handler: () => void handleCollapseRestore() },
    });
  } catch (error) {
    browserLog.warn("sync", "Collapse notification failed", {
      error: String(error),
    });
  }
}

onMounted(() => {
  void initializeApplication().catch((error: unknown) => {
    startupFailed.value = true;
    browserLog.warn("app", "Application startup failed", { error: String(error) });
  });
});

async function initializeApplication() {
  await settingsStore.ready;
  await authStore.init({ force: true });
  useNotificationsStore().startReminderTicker();
  browserLog.info("app", "Application started", {
    route: window.location.pathname,
    accessMode: accessStore.mode,
  });

  if (!navigator.onLine) syncStatus.setState("offline");

  const guardedOwner = authStore.currentUser?.id;
  const timiSyncPaused = Boolean(guardedOwner && timiSyncGate.active(guardedOwner));
  const workspaceReset =
    !timiSyncPaused && import.meta.client &&
    sessionStorage.getItem("cof-workspace-reset") === "1";
  if (workspaceReset) {
    sessionStorage.removeItem("cof-workspace-reset");
    emptyWorkspaceStores({ includePrefs: true });
  }

  migrateLegacyCalendarEvents();

  if (accessStore.isDemo) {
    syncStatus.setState("local");
    browserLog.info("sync", "Sync disabled in demo mode");
    // The local recording mode uses a new workspace without the populated sample.
    if (!(import.meta.dev && route.query.motion === "origin" && !authStore.isAuthenticated)) {
      await seedDemoWorkspaceIfNeeded();
    }
  } else if (!canSyncToCloud()) {
    stripDemoWorkspaceIfPresent();
    syncStatus.setState("local");
    browserLog.info("sync", "Cloud sync idle: local or signed-out session");
  } else if (timiSyncPaused) {
    // Never automatically pull over a local conflict draft on restart.
    syncStatus.setState("error");
    notifyTimiSyncConflict();
  } else if (consumeBackupImportFlag()) {
    
    stripDemoWorkspaceIfPresent();
    await pushToCloud({ intent: "reset" });
    browserLog.info("sync", "Backup import pushed to cloud");
  } else {
    try {
      const initialSyncUserId = authStore.currentUser?.id;
      if (!initialSyncUserId) throw new Error("Cloud session has no user identity");

      const freshWorkspace =
        import.meta.client &&
        sessionStorage.getItem("cof-workspace-fresh") === "1";
      if (workspaceReset) {
        await pushToCloud({ intent: "reset" });
        browserLog.info("sync", "Workspace reset pushed empty state");
      } else {
        if (freshWorkspace) {
          sessionStorage.removeItem("cof-workspace-fresh");
          emptyWorkspaceStores();
        }

        syncStatus.setState("syncing");
        browserLog.info("sync", "Requesting initial sync");
        const data = await backendFetch<SyncResponse>(syncEndpoint, {
          query: { userId: initialSyncUserId },
          ...getBackendFetchOptions(),
          ...(mobileStartupRequired.value ? { timeout: 15_000, retry: 0 } : {}),
        });
        if (!(await authStore.verifySessionIdentity(initialSyncUserId))) {
          throw new Error("Cloud session changed during initial sync");
        }
        const cloudBeforeApply = JSON.parse(JSON.stringify(data));
        if (!applyCloudWorkspace(data, initialSyncUserId)) {
          throw new Error("Cloud account changed during initial sync");
        }
        rememberCloudBaseline(cloudBeforeApply, initialSyncUserId);
        const initialSyncPersisted = await pushToCloud();
        if (initialSyncPersisted) {
          browserLog.info("sync", "Initial sync completed", {
            mode: authStore.authMode,
          });
        } else {
          browserLog.warn("sync", "Initial sync loaded but cloud save failed");
        }
      }
    } catch (error) {
      stripDemoWorkspaceIfPresent();
      syncStatus.setState(navigator.onLine ? "error" : "offline");
      if (mobileStartupRequired.value) throw error;
      browserLog.warn("sync", "Cloud sync unavailable, using local data");
    }
  }

  tasksStore.resetDailyTasks();
  pruneExpiredTaskRecords();
  tagsStore.normalizeTags(tasksStore.tasks);
  tasksStore.reconcileCompletionStats();
  uiStore.resolveInitialNavigation(initialPath, route.fullPath, initialMobileAppRoute && window.innerWidth < 768);
  workspaceReady.value = true;
  syncStatus.setRetry(() => {
    const owner = authStore.currentUser?.id;
    if (owner && timiSyncGate.blocked(owner)) void recoverTimiSyncConflict();
    else void pushToCloud();
  });
  window.addEventListener("online", handleOnline);
  window.addEventListener("offline", handleOffline);
  scheduleNextReset();
  window.addEventListener("pagehide", autoBackupOnPageHide);
  let lastObservedAccentColor = settingsStore.accentColor;
  syncUnsubscribers.push(
    settingsStore.$subscribe(
      (_mutation, state) => {
        if (state.accentColor === lastObservedAccentColor) return;
        lastObservedAccentColor = state.accentColor;
        void pushToCloud();
      },
      { detached: true, flush: "sync" },
    ),
  );
  [
    userStore,
    tasksStore,
    calendarEventsStore,
    branchesStore,
    rewardsStore,
    tagsStore,
  ].forEach((store) => {
    syncUnsubscribers.push(
      store.$subscribe(() => syncToCloud(), { detached: true }),
    );
  });
  syncInterval = window.setInterval(() => {
    void pushToCloud();
  }, CLOUD_SYNC_INTERVAL_MS);


  // Only an executed deletion of the exact selected record is intentional.
  // Never authorize loss from passive hydration or a board switch.
  syncUnsubscribers.push(branchesStore.$onAction(({name,args,after}) => {
    if(name!=='deleteBoard' && name!=='deleteBranch')return
    const owner=authStore.currentUser?.id
    const id=typeof args[0]==='string'?args[0]:''
    if(!owner||!id||accessStore.isDemo)return
    const boardId=name==='deleteBoard'?id:branchesStore.activeBoardId
    const board=branchesStore.boards.find(item=>item.id===boardId)
    if(!board||board.shared)return
    const graph=boardId===branchesStore.activeBoardId?branchesStore.branches:board.branches
    const keys=(name==='deleteBoard'?graph:graph.filter(branch=>branch.id===id)).map(branch=>workspaceBranchKey(boardId,branch.id))
    after(result=>{
      if(authStore.currentUser?.id===owner && result!==false)workspaceCollapseGuard.markRemoval(owner,'branches',keys)
    })
  }));
  syncUnsubscribers.push(calendarEventsStore.$onAction(({name,args,after})=>{
    if(name!=='removeCalendarEvent')return
    const owner=authStore.currentUser?.id
    const id=typeof args[0]==='string'?args[0]:''
    if(!owner||!id||accessStore.isDemo||!calendarEventsStore.events.some(event=>event.id===id))return
    after(()=>{
      if(authStore.currentUser?.id===owner && !calendarEventsStore.events.some(event=>event.id===id))workspaceCollapseGuard.markRemoval(owner,'events',[id])
    })
  }));
  showWelcomeRegistrationIfNeeded();
  syncUnsubscribers.push(tasksStore.$onAction(({ name, args, after }) => {
    if (name !== 'completeTask' || accessStore.isDemo || !authStore.isAuthenticated) return
    const account = authStore.currentUser?.id
    const task = tasksStore.tasks.find(item => item.id === args[0])
    if (!account || !task || task.done || !task.type.startsWith('TASK_') || task.sharedBoardIds?.length) return
    after(() => {
      if (task.done && authStore.currentUser?.id === account && !accessStore.isDemo) {
        recordMilestone(account, 'completion', getLocalDateKey(new Date()))
      }
    })
  }));
  if (friendsApi.canUseFriends()) friendsApi.start();
  if (sharedSync.canUseSharedBoards()) sharedSync.start();
  watch(
    () => [authStore.isAuthenticated, accessStore.isDemo, authStore.authMode] as const,
    () => {
      if (friendsApi.canUseFriends()) friendsApi.start();
      else friendsApi.stop();
      if (sharedSync.canUseSharedBoards()) sharedSync.start();
      else sharedSync.stop();
    },
  );
}

function showWelcomeRegistrationIfNeeded() {
  if (!import.meta.client) return
  if (!consumeWelcomeRegistrationPending()) return
  if (!accessStore.isDemo && authStore.isAuthenticated && authStore.currentUser) {
    recordMilestone(authStore.currentUser.id, 'registration', getLocalDateKey(new Date()))
  }

  const { toast, push } = useNotification()
  toast({
    type: "success",
    message: WELCOME_TOAST_MESSAGE,
    duration: 7000,
  })
  push({
    type: "success",
    title: WELCOME_INBOX_TITLE,
    message: WELCOME_INBOX_MESSAGE,
    detail: WELCOME_INBOX_MESSAGE,
    category: "system",
    important: true,
    toast: false,
  })

  const route = useRoute()
  const router = useRouter()
  if (route.query.welcome || route.query.oauth || route.query.refresh) {
    const nextQuery = { ...route.query }
    delete nextQuery.welcome
    delete nextQuery.oauth
    delete nextQuery.refresh
    void router.replace({ path: route.path, query: nextQuery })
  }
}

function workspaceFingerprint(workspace: Record<string, unknown>) {
  try {
    return JSON.stringify(workspace);
  } catch {
    return "";
  }
}

function getSyncErrorStatus(error: unknown): number | null {
  if (typeof error !== "object" || error === null) return null;
  const candidate = error as {
    status?: unknown;
    statusCode?: unknown;
    response?: { status?: unknown };
  };
  const status = candidate.statusCode ?? candidate.status ?? candidate.response?.status;
  return typeof status === "number" && Number.isInteger(status) ? status : null;
}

async function pushToCloud(
  options: { intent?: "sync" | "reset"; attempt?: number } = {},
): Promise<boolean> {
  const intent = options.intent ?? "sync";
  const attempt = options.attempt ?? 0;
  const guardOwner = authStore.currentUser?.id;
  if (guardOwner && timiSyncGate.active(guardOwner)) return false;
  if (accessStore.isDemo) {
    syncStatus.setState("local");
    browserLog.info("sync", "Skip sync: demo mode");
    return false;
  }
  if (!canSyncToCloud()) {
    syncStatus.setState("local");
    browserLog.info("sync", "Skip sync: local profile or signed out");
    return false;
  }
  if (!navigator.onLine) {
    syncStatus.setState("offline");
    browserLog.warn("sync", "Skip sync: offline");
    return false;
  }
  if (Date.now() < syncBackoffUntil) {
    browserLog.info("sync", "Skip sync: backoff");
    return false;
  }
  if (syncInFlight) {
    syncQueued = true;
    return false;
  }

  const requestUserId = authStore.currentUser?.id;
  if (!requestUserId) {
    syncStatus.setState("error");
    return false;
  }

  branchesStore.flushActiveBoard();
  // Freeze the same state for both the warning and the actual cloud request.
  const workspace = JSON.parse(JSON.stringify(buildCloudWorkspaceSnapshot())) as ReturnType<typeof buildCloudWorkspaceSnapshot>;
  if (authStore.currentUser?.id !== requestUserId) return false;
  const fingerprint = workspaceFingerprint(workspace);
  if (
    fingerprint &&
    fingerprint === lastSyncedFingerprint &&
    syncStatus.state.value === "synced"
  ) {
    return true;
  }

  const collapseAssessment = workspaceCollapseGuard.assess(requestUserId, workspace);
  syncInFlight = true;
  try {
    if (
      !(await authStore.verifySessionIdentity(requestUserId)) ||
      authStore.currentUser?.id !== requestUserId
    ) {
      syncStatus.setState("error");
      return false;
    }

    // A proposal can arrive during session verification; the pending gate
    // must block this already queued untagged request too.
    if (timiSyncGate.active(requestUserId)) return false;
    syncStatus.setState("syncing");
    browserLog.info("sync", "Sending cloud sync payload", { intent });
    const result = await backendFetch<SyncPushResult>(syncEndpoint, {
      method: "POST",
      ...getBackendFetchOptions(),
      ...(mobileStartupRequired.value && !workspaceReady.value ? { timeout: 15_000, retry: 0 } : {}),
      body: {
        userId: requestUserId,
        ...workspace,
        intent,
      },
    });
    // An older ordinary response must not restore a full workspace over an
    // optimistic tagged mutation that started while it was in flight.
    if (authStore.currentUser?.id !== requestUserId || timiSyncGate.active(requestUserId)) return false;
    if (result && result.persisted === false) {
      if (
        result.reason === "blocked-empty-overwrite" &&
        result.state &&
        !cloudRestoreAttempted
      ) {
        
        
        
        
        cloudRestoreAttempted = true;
        if (restoreCloudStateAfterBlock(result.state, requestUserId)) {
          syncBackoffUntil = 0;
          syncStatus.setState("synced");
          return true;
        }
      }
      if (result.reason === "blocked-empty-overwrite") {
        
        
        browserLog.error("sync", "Cloud state restore did not stop empty overwrite", {
          restoreAttempted: cloudRestoreAttempted,
        });
      }
      throw new Error("Sync not persisted");
    }
    cloudRestoreAttempted = false;
    lastSyncedFingerprint = fingerprint;
    syncBackoffUntil = 0;
    syncStatus.setState("synced");
    browserLog.info("sync", "Cloud sync completed");
    
    
    if (intent === "reset") rememberCloudBaseline(workspace, requestUserId);
    else {
      const collapse = workspaceCollapseGuard.accept(collapseAssessment);
      if (collapse) notifyWorkspaceCollapse(collapse);
    }
    return true;
  } catch (error) {
    if (timiSyncGate.active(requestUserId)) return false;
    if (attempt < 1 && navigator.onLine) {
      browserLog.warn("sync", "Cloud sync retrying once");
      await new Promise((resolve) => setTimeout(resolve, 1200));
      syncInFlight = false;
      return pushToCloud({ intent, attempt: attempt + 1 });
    }
    syncBackoffUntil = Date.now() + (navigator.onLine ? 30_000 : 5_000);
    syncStatus.setState(navigator.onLine ? "error" : "offline");
    browserLog.error("sync", "Cloud sync failed", {
      online: navigator.onLine,
      status: getSyncErrorStatus(error),
    });
    
    
    return false;
  } finally {
    syncInFlight = false;
    if (syncQueued) {
      syncQueued = false;
      void syncToCloud();
    }
  }
}

// Dedicated Timi publisher. Its exact workspace body is frozen before waiting
// for an older ordinary request, and transport retry never changes it.
async function captureTimiBaseline(owner: string, requestId: string): Promise<string | undefined> {
  const valid = () => authStore.currentUser?.id === owner && timiSyncGate.requestId(owner) === requestId;
  if (!valid() || !workspaceReady.value || !canSyncToCloud() || !globalThis.crypto?.subtle) return undefined;
  branchesStore.flushActiveBoard();
  const canonical = timiSyncFingerprintInput(buildCloudWorkspaceSnapshot());
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  // No pre-sync to force a match; the server checks the frozen local baseline
  // against the pre-proposal canonical cloud state. Reject any local drift too.
  branchesStore.flushActiveBoard();
  if (!valid() || canonical !== timiSyncFingerprintInput(buildCloudWorkspaceSnapshot())) return undefined;
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

async function publishTimiWorkspace(owner: string, requestId: string, baseFingerprint: string): Promise<TimiSyncResult> {
  const valid = () => authStore.currentUser?.id === owner && timiSyncGate.requestId(owner) === requestId;
  if (!valid() || !canSyncToCloud() || !navigator.onLine) return 'unavailable';
  branchesStore.flushActiveBoard();
  const frozen = JSON.parse(JSON.stringify(buildCloudWorkspaceSnapshot())) as ReturnType<typeof buildCloudWorkspaceSnapshot>;
  const fingerprint = workspaceFingerprint(frozen);
  const collapseAssessment = workspaceCollapseGuard.assess(owner, frozen);
  const body = { userId: owner, ...frozen, intent: 'sync', timiRequestId: requestId, timiBaseFingerprint: baseFingerprint };
  const waitUntil = Date.now() + 10_000;
  while (syncInFlight && valid() && Date.now() < waitUntil) await new Promise(resolve => setTimeout(resolve, 50));
  if (syncInFlight || !valid()) return 'unavailable';
  syncInFlight = true;
  try {
    if (!(await authStore.verifySessionIdentity(owner)) || !valid()) return 'unavailable';
    syncStatus.setState('syncing');
    for (let attempt = 0; attempt < 2 && valid(); attempt++) {
      try {
        const response = await backendFetch<SyncPushResult & { timiRequestId?: string; alreadyApplied?: boolean }>(syncEndpoint, {
          ...getBackendFetchOptions(), method: 'POST', retry: 0, timeout: 15_000, body,
        });
        if (!valid()) return 'unavailable';
        if (response?.persisted !== true || response.timiRequestId !== requestId) return 'unavailable';
        if (response.alreadyApplied) {
          // A replay can be successful even after another device changed state.
          // Keep the gate paused until the user safely reconciles cloud data.
          syncStatus.setState('error');
          notifyTimiSyncConflict();
          return 'persisted-paused';
        }
        lastSyncedFingerprint = fingerprint;
        syncBackoffUntil = 0;
        syncStatus.setState('synced');
        const collapse = workspaceCollapseGuard.accept(collapseAssessment);
        if (collapse) notifyWorkspaceCollapse(collapse);
        return 'persisted';
      } catch (error) {
        if (getSyncErrorStatus(error) === 409) {
          syncStatus.setState('error');
          notifyTimiSyncConflict();
          return 'conflict';
        }
        if (attempt || !valid() || !navigator.onLine) break;
        // Ambiguous transport result: retry the exact same tagged payload.
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }
    syncStatus.setState('error');
    notifyTimiSyncConflict();
    return 'unavailable';
  } finally { syncInFlight = false; }
}

let recoveringTimiSync = false;
function notifyTimiSyncConflict() {
  try {
    const { toast } = useNotification();
    toast({ type: 'warning', duration: 10000,
      message: 'Синхронизация приостановлена: данные могли измениться на другом устройстве.',
      action: { label: 'Сверить с облаком', handler: () => void recoverTimiSyncConflict() },
    });
  } catch { /* The guard is independent of notification presentation. */ }
}

async function recoverTimiSyncConflict() {
  const owner = authStore.currentUser?.id;
  if (!owner || !timiSyncGate.blocked(owner) || recoveringTimiSync) return;
  const requestId = timiSyncGate.requestId(owner)!;
  recoveringTimiSync = true;
  try {
    if (!await confirm('Сначала сохраним локальную резервную копию. Затем загрузим актуальные данные из облака вместо локального состояния. Продолжить?', { confirmLabel: 'Сохранить копию и загрузить' })) return;
    if (authStore.currentUser?.id !== owner || timiSyncGate.requestId(owner) !== requestId) return;
    branchesStore.flushActiveBoard();
    // Only workspace data; no account or credential records in this backup.
    const workspace = buildWorkspaceSnapshot();
    const fingerprint = workspaceFingerprint(workspace);
    const backup = JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), data: {}, workspace });
    const backupKey = 'cof-timi-conflict-backup:' + owner + ':' + requestId + ':recovery:' + Date.now();
    localStorage.setItem(backupKey, backup);
    if (localStorage.getItem(backupKey) !== backup) throw new Error('Conflict backup could not be verified');
    const data = await backendFetch<SyncResponse>(syncEndpoint, {
      query: { userId: owner }, ...getBackendFetchOptions(), retry: 0, timeout: 15000,
    });
    branchesStore.flushActiveBoard();
    if (authStore.currentUser?.id !== owner || timiSyncGate.requestId(owner) !== requestId ||
        workspaceFingerprint(buildWorkspaceSnapshot()) !== fingerprint ||
        !(await authStore.verifySessionIdentity(owner))) throw new Error('Workspace changed during reconciliation');
    // Identity verification itself is asynchronous; recapture before replacing.
    branchesStore.flushActiveBoard();
    if (authStore.currentUser?.id !== owner || workspaceFingerprint(buildWorkspaceSnapshot()) !== fingerprint ||
        !data || !data.tasks || !data.branches) throw new Error('Cloud workspace incomplete or local data changed');
    const cloudBeforeApply = JSON.parse(JSON.stringify(data));
    if (!applyCloudWorkspace(data, owner)) throw new Error('Cloud workspace was not loaded');
    persistWorkspaceStores();
    rememberCloudBaseline(cloudBeforeApply, owner);
    lastSyncedFingerprint = workspaceFingerprint(buildCloudWorkspaceSnapshot());
    if (!timiSyncGate.recover(owner, requestId)) throw new Error('Conflict marker changed');
    syncStatus.setState('synced');
    // Give the user a portable recovery copy as well as an owner-scoped local backup.
    const link = document.createElement('a');
    const url = URL.createObjectURL(new Blob([backup], { type: 'application/json' }));
    link.href = url; link.download = 'cof-conflict-backup.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    syncStatus.setState('error');
    notifyTimiSyncConflict();
  } finally { recoveringTimiSync = false; }
}

const unregisterTimiPublisher = timiSyncGate.register(publishTimiWorkspace, captureTimiBaseline);
const syncToCloud = useDebounceFn(() => void pushToCloud(), 2000);

onUnmounted(() => {
  unregisterTimiPublisher();
  window.removeEventListener("pagehide", autoBackupOnPageHide);
  window.removeEventListener("online", handleOnline);
  window.removeEventListener("offline", handleOffline);
  if (dailyResetTimer !== null) window.clearTimeout(dailyResetTimer);
  if (syncInterval !== null) window.clearInterval(syncInterval);
  syncUnsubscribers.splice(0).forEach((unsubscribe) => unsubscribe());
  friendsApi.stop();
  sharedSync.stop();
});

async function handleOnline() {
  browserLog.info("network", "Connection restored");
  if (authStore.authMode === "cloud" && !authStore.isAuthenticated) {
    await authStore.init({ force: true });
    if (authStore.isAuthenticated) {
      window.location.reload();
      return;
    }
  }
  void syncToCloud();
}

function handleOffline() {
  syncStatus.setState("offline");
  browserLog.warn("network", "Connection lost");
}

function pruneExpiredTaskRecords() {
  const completedIds = tasksStore.tasks
    .filter((task) => task.done)
    .map((task) => task.id);
  tasksStore.pruneExpiredTasks();
  const remaining = new Set(tasksStore.tasks.map((task) => task.id));
  completedIds.forEach((id) => {
    if (!remaining.has(id)) branchesStore.removeTaskFromMilestones(id);
  });
}

function scheduleNextReset() {
  const now = new Date();
  const next4AM = new Date(now);
  next4AM.setDate(now.getDate() + 1);
  next4AM.setHours(4, 0, 0, 0);

  dailyResetTimer = window.setTimeout(() => {
    tasksStore.resetDailyTasks();
    pruneExpiredTaskRecords();
    scheduleNextReset();
  }, next4AM.getTime() - now.getTime());
}


function autoBackupOnPageHide(event: PageTransitionEvent) {
  if (event.persisted) return;
  if (accessStore.isDemo || !settingsStore.autoBackup) return;
  saveAutoBackup();
  settingsStore.recordBackup();
}
</script>
