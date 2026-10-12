<template>
  <AppLaunchScreen />
  <PageLoadingOverlay />
  <NuxtLayout v-if="!fatalError">
    <NuxtPage />
    <ConfirmDialog />
  </NuxtLayout>
  <CustomCursor />
</template>

<script setup lang="ts">
import { useDebounceFn } from "@vueuse/core";
import { v4 as uuidv4 } from "uuid";
import { getBackendFetchOptions, getBackendUrl } from "~/utils/backend";
import { buildCloudWorkspaceSnapshot, consumeBackupImportFlag, saveAutoBackup } from "~/utils/backup";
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

const fatalError = useError()

useHead({
  meta: [
    {
      name: "yandex-verification",
      content: "14510841d1302b8d",
    },
  ],

  script: [
    {
      key: "yandex-metrika",
      type: "text/javascript",
      innerHTML: `
        (function(m,e,t,r,i,k,a){
          m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
          m[i].l=1*new Date();
          for (var j = 0; j < document.scripts.length; j++) {
            if (document.scripts[j].src === r) { return; }
          }
          k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)
        })(window, document,'script','https://mc.yandex.ru/metrika/tag.js?id=111913443', 'ym');

        ym(111913443, 'init', {
          ssr: true,
          webvisor: true,
          clickmap: true,
          ecommerce: "dataLayer",
          referrer: document.referrer,
          url: location.href,
          accurateTrackBounce: true,
          trackLinks: true
        });
      `,
    },
  ],

  noscript: [
    {
      key: "yandex-metrika-noscript",
      innerHTML: `<div><img src="https://mc.yandex.ru/watch/111913443" style="position:absolute; left:-9999px;" alt="" /></div>`,
    },
  ],
});

const tasksStore = useTasksStore();
const settingsStore = useSettingsStore();
const userStore = useUserStore();
const branchesStore = useBranchesStore();
const rewardsStore = useRewardsStore();
const tagsStore = useTagsStore();
const uiStore = useUIStore();
const authStore = useAuthStore();
const accessStore = useAccessStore();
const syncStatus = useSyncStatus();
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
let lastSyncErrorNotifyAt = 0;
let syncBackoffUntil = 0;
let syncInFlight = false;
let syncQueued = false;
let syncInterval: number | null = null;
let cloudRestoreAttempted = false;
/** Счётчики последнего применённого облачного состояния: ориентир для схлопывания. */
let cloudBaselineCounts: { tasks: number; branches: number } | null = null;
let cloudCollapseWarned = false;
const SYNC_ERROR_NOTIFY_COOLDOWN_MS = 10 * 60 * 1000;
const CLOUD_SYNC_INTERVAL_MS = 1_000;

type SyncResponse = {
  user?: Partial<typeof userStore.$state>;
  tasks?: Partial<typeof tasksStore.$state>;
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

const deviceUserId = useState<string>("user-id", () => {
  if (import.meta.client) {
    let id = localStorage.getItem("user-id") ?? "";
    if (!id) {
      id = uuidv4();
      localStorage.setItem("user-id", id);
    }
    return id;
  }

  return "server";
});

const syncUserId = computed(
  () => authStore.currentUser?.id || deviceUserId.value,
);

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

/** Применяем облачное состояние в сторы: начальный pull и восстановление после блокировки. */
function applyCloudWorkspace(data: SyncResponse) {
  const skipDemoCloud = !accessStore.isDemo && syncLooksLikeDemo(data);
  if (!skipDemoCloud) {
    if (data.user) userStore.$patch(data.user);
    if (data.tasks) {
      tasksStore.$patch(data.tasks);
      tasksStore.sanitizeLoadedTasks();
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
    // Чужое демо-дерево не должно затирать рабочее пространство, но инбокс
    // уведомлений трогать нельзя: это данные человека, а не демо.
    emptyWorkspaceStores({ keepInbox: true });
    persistWorkspaceStores();
    browserLog.info("sync", "Ignored demo payload on a real account");
  }
  if (data.ui) uiStore.$patch(data.ui);
  if (data.settings) {
    settingsStore.$patch(data.settings);
    settingsStore.applyRuntimeSettings();
  }
  stripDemoWorkspaceIfPresent();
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

/** Сервер не принял пустое состояние поверх непустого — берём актуальное из ответа. */
function restoreCloudStateAfterBlock(state: SyncResponse): boolean {
  const tasksBefore = tasksStore.tasks.length;
  const sentFingerprintLength = workspaceFingerprint(
    buildCloudWorkspaceSnapshot(),
  ).length;
  applyCloudWorkspace(state);
  persistWorkspaceStores();
  const restoredFingerprint = workspaceFingerprint(buildCloudWorkspaceSnapshot());
  if (restoredFingerprint) lastSyncedFingerprint = restoredFingerprint;
  rememberCloudBaseline();
  browserLog.warn("sync", "Empty workspace blocked by cloud, restored cloud state", {
    tasks: tasksStore.tasks.length,
    tasksBefore,
    tags: tagsStore.tags.length,
    branches: branchesStore.branches.length,
    sentFingerprintLength,
    restoredFingerprintLength: restoredFingerprint.length,
    stateIsEmpty: !state.tasks && !state.branches && !state.tags,
  });
  notifyCloudStateRestored();
  return true;
}

/** Запоминаем счётчики облачного состояния: с ними сравниваем перед отправкой. */
function rememberCloudBaseline() {
  cloudBaselineCounts = {
    tasks: tasksStore.tasks.length,
    branches: branchesStore.branches.length,
  };
  cloudCollapseWarned = false;
}

function countWorkspace(): { tasks: number; branches: number } {
  return {
    tasks: tasksStore.tasks.length,
    branches: branchesStore.branches.length,
  };
}

/**
 * Локальное состояние резко меньше последнего облачного — вероятно, чужая или
 * повреждённая копия. Запись не блокируем, но предупреждаем один раз.
 */
function isWorkspaceCollapsed(
  current: { tasks: number; branches: number },
): boolean {
  if (!cloudBaselineCounts || cloudCollapseWarned) return false;
  const lostTasks =
    cloudBaselineCounts.tasks >= 2 && current.tasks * 2 < cloudBaselineCounts.tasks;
  const lostBranches =
    cloudBaselineCounts.branches >= 2 &&
    current.branches * 2 < cloudBaselineCounts.branches;
  return lostTasks || lostBranches;
}

async function handleCollapseRestore() {
  try {
    const result = await backendFetch<{
      workspace: SyncResponse;
      exportedAt?: string;
    }>(getBackendUrl("/api/backup/restore"), {
      method: "POST",
      ...getBackendFetchOptions(),
      body: {},
    });
    if (!result?.workspace) throw new Error("Backup restore returned no workspace");
    applyCloudWorkspace(result.workspace);
    persistWorkspaceStores();
    rememberCloudBaseline();
    const restoredFingerprint = workspaceFingerprint(buildCloudWorkspaceSnapshot());
    if (restoredFingerprint) lastSyncedFingerprint = restoredFingerprint;
    browserLog.info("sync", "Collapsed workspace restored from server backup", {
      tasks: tasksStore.tasks.length,
    });
    // Перезагружаемся только после удачного возврата: при ошибке человек должен
    // увидеть текст, а не пустой экран.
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

function notifyWorkspaceCollapse(
  current: { tasks: number; branches: number },
) {
  cloudCollapseWarned = true;
  const before = cloudBaselineCounts ?? current;
  const taskDelta = before.tasks - current.tasks;
  const branchDelta = before.branches - current.branches;
  const message =
    taskDelta >= branchDelta
      ? `Задач стало ${current.tasks} вместо ${before.tasks}.`
      : `Веток стало ${current.branches} вместо ${before.branches}.`;
  const detail =
    "Облачная копия схлопнулась вместе с локальной. Если это не задумано, верните данные из последней копии.";
  browserLog.warn("sync", "Workspace collapsed before push", {
    tasks: current.tasks,
    branches: current.branches,
    baselineTasks: before.tasks,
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

onMounted(async () => {
  await settingsStore.ready;
  await authStore.init();
  browserLog.info("app", "Application started", {
    route: window.location.pathname,
    accessMode: accessStore.mode,
  });

  syncStatus.setRetry(() => void pushToCloud());
  window.addEventListener("online", handleOnline);
  window.addEventListener("offline", handleOffline);
  if (!navigator.onLine) syncStatus.setState("offline");

  const workspaceReset =
    import.meta.client &&
    sessionStorage.getItem("cof-workspace-reset") === "1";
  if (workspaceReset) {
    sessionStorage.removeItem("cof-workspace-reset");
    emptyWorkspaceStores({ includePrefs: true });
  }

  if (accessStore.isDemo) {
    syncStatus.setState("local");
    browserLog.info("sync", "Sync disabled in demo mode");
    await seedDemoWorkspaceIfNeeded();
  } else if (!canSyncToCloud()) {
    stripDemoWorkspaceIfPresent();
    syncStatus.setState("local");
    browserLog.info("sync", "Cloud sync idle: local or signed-out session");
  } else if (consumeBackupImportFlag()) {
    // JSON / auto-backup restore must win over an empty or stale cloud snapshot.
    stripDemoWorkspaceIfPresent();
    await pushToCloud({ intent: "reset" });
    browserLog.info("sync", "Backup import pushed to cloud");
  } else {
    try {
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
          query: { userId: syncUserId.value },
          ...getBackendFetchOptions(),
        });
        applyCloudWorkspace(data);
        rememberCloudBaseline();
        const initialSyncPersisted = await pushToCloud();
        if (initialSyncPersisted) {
          browserLog.info("sync", "Initial sync completed", {
            mode: authStore.authMode,
          });
        } else {
          browserLog.warn("sync", "Initial sync loaded but cloud save failed");
        }
      }
    } catch {
      stripDemoWorkspaceIfPresent();
      syncStatus.setState(navigator.onLine ? "error" : "offline");
      browserLog.warn("sync", "Cloud sync unavailable, using local data");
    }
  }

  tasksStore.resetDailyTasks();
  pruneExpiredTaskRecords();
  tagsStore.normalizeTags(tasksStore.tasks);
  tasksStore.reconcileCompletionStats();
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

  showWelcomeRegistrationIfNeeded();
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
});

function showWelcomeRegistrationIfNeeded() {
  if (!import.meta.client) return
  if (!consumeWelcomeRegistrationPending()) return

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

function notifySyncFailure(online: boolean) {
  const now = Date.now();
  if (now - lastSyncErrorNotifyAt < SYNC_ERROR_NOTIFY_COOLDOWN_MS) return;

  const { push, notificationHistory } = useNotification();
  const title = online ? "Синхронизация не удалась" : "Нет соединения";
  if (
    notificationHistory.value.some(
      (item) => item.title === title && item.read === false,
    )
  ) {
    lastSyncErrorNotifyAt = now;
    return;
  }

  lastSyncErrorNotifyAt = now;
  push({
    type: "error",
    category: "system",
    important: true,
    toast: false,
    title,
    message: online
      ? "Не удалось сохранить данные в облаке."
      : "Сеть недоступна, облако не обновлено.",
    detail: online
      ? "Сервер не принял изменения. Проверьте вход и повторите позже — локальные данные на этом устройстве сохранены."
      : "Нет сети, поэтому облачная копия не обновилась. Задачи и доска остаются на этом устройстве и уйдут в облако после восстановления связи.",
  });
}

async function pushToCloud(
  options: { intent?: "sync" | "reset"; attempt?: number } = {},
): Promise<boolean> {
  const intent = options.intent ?? "sync";
  const attempt = options.attempt ?? 0;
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

  branchesStore.flushActiveBoard();
  const workspace = buildCloudWorkspaceSnapshot();
  const fingerprint = workspaceFingerprint(workspace);
  if (
    fingerprint &&
    fingerprint === lastSyncedFingerprint &&
    syncStatus.state.value === "synced"
  ) {
    return true;
  }

  syncInFlight = true;
  try {
    syncStatus.setState("syncing");
    browserLog.info("sync", "Sending cloud sync payload", { intent });
    const collapsedTo = countWorkspace();
    const collapsed = intent !== "reset" && isWorkspaceCollapsed(collapsedTo);
    const result = await backendFetch<SyncPushResult>(syncEndpoint, {
      method: "POST",
      ...getBackendFetchOptions(),
      body: {
        userId: syncUserId.value,
        ...workspace,
        intent,
      },
    });
    if (result && result.persisted === false) {
      if (
        result.reason === "blocked-empty-overwrite" &&
        result.state &&
        !cloudRestoreAttempted
      ) {
        // Сервер отказался писать только потому, что у него есть данные, а у нас нет.
        // Любое решение «а вдруг восстановление ничего не поменяет» здесь вредно:
        // пустой workspace всё равно содержит user, settings и ui, поэтому снимок
        // до и после совпадает и проверка молча съедала восстановление.
        cloudRestoreAttempted = true;
        if (restoreCloudStateAfterBlock(result.state)) {
          syncBackoffUntil = 0;
          syncStatus.setState("synced");
          return true;
        }
      }
      if (result.reason === "blocked-empty-overwrite") {
        // Повторная блокировка после восстановления: состояние из ответа разобрать
        // не удалось. Второй раз не повторяем — уходим в backoff, без цикла.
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
    // Предупреждаем только после того, как запись реально прошла: иначе
    // при обрыве сети человек получил бы ложную тревогу.
    if (collapsed) notifyWorkspaceCollapse(collapsedTo);
    return true;
  } catch (error) {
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
    // Background sync failures are reflected by the sync indicator. Do not
    // flood the notification inbox while the server or network is unavailable.
    return false;
  } finally {
    syncInFlight = false;
    if (syncQueued) {
      syncQueued = false;
      void syncToCloud();
    }
  }
}

const syncToCloud = useDebounceFn(() => void pushToCloud(), 2000);

onUnmounted(() => {
  window.removeEventListener("pagehide", autoBackupOnPageHide);
  window.removeEventListener("online", handleOnline);
  window.removeEventListener("offline", handleOffline);
  if (dailyResetTimer !== null) window.clearTimeout(dailyResetTimer);
  if (syncInterval !== null) window.clearInterval(syncInterval);
  syncUnsubscribers.splice(0).forEach((unsubscribe) => unsubscribe());
  friendsApi.stop();
  sharedSync.stop();
});

function handleOnline() {
  browserLog.info("network", "Connection restored");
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

/**
 * Авто-бэкап при уходе со страницы. Событие pagehide приходит и при уходе в
 * bfcache: копию тогда не переписываем, страница не выгружалась.
 */
function autoBackupOnPageHide(event: PageTransitionEvent) {
  if (event.persisted) return;
  if (accessStore.isDemo || !settingsStore.autoBackup) return;
  saveAutoBackup();
  settingsStore.recordBackup();
}
</script>
