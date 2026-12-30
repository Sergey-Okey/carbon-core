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
import { SHARED_EXPECTED_ACCOUNT_HEADER } from "~/shared/sharedAccountBinding";
import { timiSyncGate, type TimiSyncResult } from "~/shared/timiSyncGuard";
import { browserPersonalSyncJournal, decidePersonalSync, equivalentLegacyWorkspace, isSyncFingerprint, personalSyncFingerprint, type PersonalSyncBase } from "~/shared/personalSyncPolicy";
import { timiSyncFingerprintInput } from "~/shared/timiSyncFingerprint";
import { mergePersonalWorkspace, samePersonalWorkspace } from "~/shared/personalSyncMerge";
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
import { isMobileViewportNow } from "~/utils/mobileViewport";
import { millisecondsUntilDailyReset } from "~/utils/dailyReset";

const fatalError = useError()
const route = useRoute()
const initialPath = import.meta.client
  ? window.location.pathname + window.location.search + window.location.hash
  : ''
const initialMobileAppRoute = import.meta.client && isMobileViewportNow() && (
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
const personalBlocked = new Set<string>();
let personalReadyOwner: string | undefined;
let personalBase: PersonalSyncBase | undefined;
// A migration-only dual baseline is trusted only while the identical local snapshot remains current.
let personalMigrationBase: (PersonalSyncBase & { owner: string }) | undefined;
let recoveringPersonalSync = false;
const personalJournal = browserPersonalSyncJournal;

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
  baseFingerprint?: string;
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

type PersonalCloudRead = { state: SyncResponse; baseFingerprint: string };
const PERSONAL_PULL_INTERVAL_MS = 15_000;
let personalCloudRead = { owner: "", at: 0 };
let personalBaseSnapshot: { owner: string; base: PersonalSyncBase; workspace: SyncResponse; remote: SyncResponse } | undefined;

async function readPersonalCloud(owner: string): Promise<PersonalCloudRead> {
  const result = await backendFetch<PersonalCloudRead>(syncEndpoint, {
    query: { userId: owner, protocol: "2" }, ...getBackendFetchOptions(), cache: "no-store", retry: 0, timeout: 15_000,
  });
  if (!result?.state || !isSyncFingerprint(result.baseFingerprint) ||
      await personalSyncFingerprint(result.state) !== result.baseFingerprint) {
    throw new Error("Unverified cloud baseline");
  }
  personalCloudRead = { owner, at: Date.now() };
  return result;
}

function observedWorkspaceOwner(journal = personalJournal()) {
  return journal.owner() || journal.legacyOwnerHint();
}

function freezePersonalSync(owner: string) {
  const newlyBlocked = !personalBlocked.has(owner);
  personalBlocked.add(owner);
  try {
    const journal = personalJournal();
    journal.block(owner);
    if (newlyBlocked && (!observedWorkspaceOwner(journal) || observedWorkspaceOwner(journal) === owner) && !journal.readDraft(owner)) {
      journal.saveDraft(owner, buildWorkspaceSnapshot({ persist: false }));
    }
  } catch { /* runtime guard still blocks writes; recovery cannot replace without verified backup */ }
  syncStatus.setState("error");
  if (newlyBlocked) notifyPersonalSyncConflict();
}

function isPersonalBlocked(owner: string) {
  if (personalBlocked.has(owner)) return true;
  try { return personalJournal().blocked(owner); } catch { return true; }
}

function notifyPersonalSyncConflict() {
  try {
    useNotification().toast({
      type: "warning", duration: 10000,
      message: (() => {
        try {
          const owner = observedWorkspaceOwner();
          if (owner && owner !== authStore.currentUser?.id) return "В браузере остались локальные данные другого аккаунта. Сохраним их отдельно перед переключением.";
        } catch { /* use generic conflict text */ }
        return "Локальные данные не совпадают с облаком. Синхронизация приостановлена, чтобы ничего не потерять.";
      })(),
      action: { label: "Сверить с облаком", handler: () => void recoverPersonalSyncConflict() },
    });
  } catch { /* the guard is independent of notification presentation */ }
}

function acknowledgePersonalSync(owner: string, cloud: string, local: string, startShared = true, snapshot?: SyncResponse, remote?: SyncResponse) {
  const base = { cloud, local };
  personalJournal().acknowledge(owner, base, snapshot, remote);
  personalBaseSnapshot = undefined;
  if (snapshot && (cloud === local || remote && equivalentLegacyWorkspace(snapshot, remote))) {
    const workspace = JSON.parse(JSON.stringify(snapshot)) as SyncResponse;
    personalBaseSnapshot = { owner, base, workspace, remote: cloud === local ? workspace : JSON.parse(JSON.stringify(remote)) };
  }
  personalMigrationBase = undefined;
  personalBase = base;
  personalReadyOwner = owner;
  if (startShared && workspaceReady.value && sharedSync.canTrackSharedBoards()) sharedSync.start();
}

function localWorkspaceIsFresh() {
  // An empty task list is not proof of an empty business workspace.
  return userStore.leaguePoints === 0 && userStore.completedTasksCount === 0 &&
    !tasksStore.tasks.length && !tasksStore.deletedTasks.length &&
    !tasksStore.completedTasksHistory.length && !tasksStore.completionLog.length && !tasksStore.purgedTaskIds.length &&
    !calendarEventsStore.events.length && !calendarEventsStore.calendarReminderLinks.length &&
    !tagsStore.tags.length && !rewardsStore.rewards.length &&
    branchesStore.boards.length <= 1 && branchesStore.boards.every(board =>
      board.name === "Доска" && !board.shared && !board.branches.length && !board.edges.length && !board.tasks?.length) &&
    !branchesStore.branches.length && !branchesStore.edges.length;
}

/** Try a verified pull/rebase without treating a stale CAS as data loss.
 * The server still performs its own compare-and-swap on every subsequent POST. */
async function reconcilePersonalWorkspace(owner: string, data: PersonalCloudRead, base: PersonalSyncBase, local: SyncResponse): Promise<"synced" | "pending" | "conflict" | "changed"> {
  const journal = personalJournal();
  const raw = workspaceFingerprint(local);
  const valid = () => authStore.currentUser?.id === owner && journal.owner() === owner &&
    !timiSyncGate.active(owner) && !isPersonalBlocked(owner) && !journal.restoring(owner) &&
    !journal.resetPending(owner) && journal.tab(owner)?.cloud === base.cloud && journal.tab(owner)?.local === base.local &&
    workspaceFingerprint(buildCloudWorkspaceSnapshot({ persist: false })) === raw;
  if (!valid()) return "changed";
  const hash = await personalSyncFingerprint(local);
  let merged: SyncResponse | undefined;
  if (hash === data.baseFingerprint || equivalentLegacyWorkspace(local, data.state)) merged = local;
  else if (hash === base.local) merged = data.state;
  else if (data.baseFingerprint === base.cloud) return "pending";
  else {
    const memory = personalBaseSnapshot;
    const candidate = memory?.owner === owner && memory.base.cloud === base.cloud && memory.base.local === base.local
      ? memory : journal.readMergeAncestor(owner);
    if (candidate && await personalSyncFingerprint(candidate.workspace) === base.local &&
        await personalSyncFingerprint(candidate.remote) === base.cloud &&
        equivalentLegacyWorkspace(candidate.workspace, candidate.remote)) {
      merged = mergePersonalWorkspace(candidate.remote, local, data.state) as SyncResponse | undefined;
    }
  }
  if (!(await authStore.verifySessionIdentity(owner)) || !valid()) return "changed";
  if (!merged) return "conflict";
  // A dirty snapshot must be durably preserved before replacing any stores.
  const dirty = hash !== base.local;
  const needsApply = !samePersonalWorkspace(merged, local);
  const matchesCloud = samePersonalWorkspace(merged, data.state) || equivalentLegacyWorkspace(merged, data.state);
  const cloudSnapshot = JSON.parse(JSON.stringify(data.state)) as SyncResponse;
  let resumeShared: (() => void) | undefined;
  try {
    if (needsApply && dirty) journal.saveDraft(owner, buildWorkspaceSnapshot({ persist: false }));
    resumeShared = needsApply ? sharedSync.pauseForWorkspaceReplacement() : undefined;
    if (!valid()) return "changed";
    if (needsApply) {
      emptyWorkspaceStores({ keepInbox: true });
      if (!applyCloudWorkspace(JSON.parse(JSON.stringify(merged)), owner)) throw new Error("Workspace account changed during rebase");
      persistWorkspaceStores();
    }
    const normalized = buildCloudWorkspaceSnapshot({ persist: false });
    const normalizedRaw = workspaceFingerprint(normalized);
    const normalizedHash = await personalSyncFingerprint(normalized);
    if (authStore.currentUser?.id !== owner || timiSyncGate.active(owner) ||
        workspaceFingerprint(buildCloudWorkspaceSnapshot({ persist: false })) !== normalizedRaw) {
      // The old baseline must not authorize a write after partial replacement.
      freezePersonalSync(owner);
      return "changed";
    }
    rememberCloudBaseline(cloudSnapshot, owner);
    if (matchesCloud) {
      // A passive hydration may normalize graph/UI data; do not immediately
      // overwrite the cloud solely because of that normalization.
      acknowledgePersonalSync(owner, data.baseFingerprint, normalizedHash, false, normalized, cloudSnapshot);
      if (normalizedHash !== data.baseFingerprint && equivalentLegacyWorkspace(normalized, data.state)) {
        personalMigrationBase = { owner, cloud: data.baseFingerprint, local: normalizedHash };
      }
      journal.clearDraft(owner);
      lastSyncedFingerprint = normalizedRaw;
      syncStatus.setState("synced");
      if (workspaceReady.value && sharedSync.canTrackSharedBoards()) sharedSync.start();
      return "synced";
    }
    // Preserve both the old draft and the new rebased snapshot. The merged
    // state is not acknowledged as uploaded until the next CAS succeeds.
    journal.saveDraft(owner, buildWorkspaceSnapshot({ persist: false }));
    acknowledgePersonalSync(owner, data.baseFingerprint, data.baseFingerprint, false, cloudSnapshot);
    lastSyncedFingerprint = workspaceFingerprint(cloudSnapshot);
    syncStatus.setState("syncing");
    if (workspaceReady.value && sharedSync.canTrackSharedBoards()) sharedSync.start();
    return "pending";
  } catch (error) {
    freezePersonalSync(owner);
    throw error;
  } finally { resumeShared?.(); }
}

async function establishPersonalSync(owner: string, fresh = false) {
  const journal = personalJournal();
  const blocked = isPersonalBlocked(owner);
  if (journal.restoring(owner)) { freezePersonalSync(owner); return false; }
  const archives = journal.archives(owner);
  if (!blocked) stripDemoWorkspaceIfPresent();
  // A stale caller/UI marker cannot bypass the current business-state proof.
  fresh = fresh && localWorkspaceIsFresh();
  const ownerAtStart = observedWorkspaceOwner(journal);
  const draft = journal.readDraft(owner);
  const pendingDraft = journal.readDraft(owner, true);
  const fullSnapshot = buildWorkspaceSnapshot({ persist: false });
  const fullLocal = timiSyncFingerprintInput(fullSnapshot);
  const originalDraftRaw = draft ? timiSyncFingerprintInput(draft) : undefined;
  const pendingDraftRaw = pendingDraft ? timiSyncFingerprintInput(pendingDraft) : undefined;
  const equivalentDrafts = !!draft && !!pendingDraft && equivalentLegacyWorkspace(draft, fullSnapshot) && equivalentLegacyWorkspace(pendingDraft, fullSnapshot);
  const firstUpgrade = !fresh && !journal.tab(owner) && !journal.acknowledged(owner) && !journal.resetPending(owner) && (!ownerAtStart || ownerAtStart === owner) && (blocked ? equivalentDrafts : (!draft && !pendingDraft || equivalentDrafts));
  if ((blocked && !firstUpgrade) || archives.length) {
    // Older releases sometimes left a blocked marker after the exact same
    // workspace was already saved. Clear redundant drafts only after proving
    // all copies are identical; never discard an unrelated offline draft.
    const allCopiesMatch = () => {
      try {
        return journal.draftsExactlyMatch(owner, fullSnapshot) && journal.archives(owner).every(item => {
          const copy = JSON.parse(item.backup).workspace;
          return copy && typeof copy === "object" && !Array.isArray(copy) && samePersonalWorkspace(copy, fullSnapshot);
        });
      } catch { return false; }
    };
    if (ownerAtStart === owner && !journal.resetPending(owner) && allCopiesMatch()) {
      const current = buildCloudWorkspaceSnapshot({ persist: false });
      const cloud = await readPersonalCloud(owner);
      if (samePersonalWorkspace(current, cloud.state) &&
          await authStore.verifySessionIdentity(owner) && authStore.currentUser?.id === owner &&
          observedWorkspaceOwner(journal) === owner && !timiSyncGate.active(owner) &&
          !journal.resetPending(owner) && !journal.restoring(owner) &&
          timiSyncFingerprintInput(buildWorkspaceSnapshot({ persist: false })) === fullLocal &&
          samePersonalWorkspace(buildCloudWorkspaceSnapshot({ persist: false }), cloud.state) && allCopiesMatch()) {
        acknowledgePersonalSync(owner, cloud.baseFingerprint, cloud.baseFingerprint, false, current);
        journal.clearDraft(owner);
        journal.clearArchives(owner, archives);
        journal.unblock(owner);
        personalBlocked.delete(owner);
        rememberCloudBaseline(cloud.state, owner);
        lastSyncedFingerprint = workspaceFingerprint(current);
        syncStatus.setState("synced");
        if (workspaceReady.value && sharedSync.canTrackSharedBoards()) sharedSync.start();
        return true;
      }
    }
    freezePersonalSync(owner);
    return false;
  }
  if (!journal.resetPending(owner) && pendingDraft && pendingDraftRaw !== fullLocal && !(firstUpgrade && equivalentDrafts)) {
    freezePersonalSync(owner);
    return false;
  }
  const local = buildCloudWorkspaceSnapshot({ persist: false });
  const localRaw = workspaceFingerprint(local);
  const localHash = await personalSyncFingerprint(local);
  const data = await readPersonalCloud(owner);
  if (!(await authStore.verifySessionIdentity(owner)) || authStore.currentUser?.id !== owner ||
      workspaceFingerprint(buildCloudWorkspaceSnapshot({ persist: false })) !== localRaw || timiSyncGate.active(owner)) return false;
  const previousOwner = observedWorkspaceOwner(journal);
  // Shared browser storage may still contain another account's data.
  if (previousOwner && previousOwner !== owner && !fresh && !localWorkspaceIsFresh()) {
    freezePersonalSync(owner);
    return false;
  }
  const decision = decidePersonalSync({
    remote: data.baseFingerprint, local: localHash, tab: journal.tab(owner),
    acknowledged: journal.acknowledged(owner), fresh: fresh || localWorkspaceIsFresh() && !journal.tab(owner) && !journal.acknowledged(owner),
    reset: journal.resetPending(owner), resetBaseline: journal.resetBaseline(owner), blocked: isPersonalBlocked(owner),
  });
  const stillFirstUpgrade = () => firstUpgrade && isPersonalBlocked(owner) === blocked && observedWorkspaceOwner(journal) === ownerAtStart && !journal.tab(owner) && !journal.acknowledged(owner) && !journal.resetPending(owner) && !journal.restoring(owner) && !journal.archives(owner).length && timiSyncFingerprintInput(buildWorkspaceSnapshot({ persist: false })) === fullLocal && (() => {
    const original = journal.readDraft(owner), latest = journal.readDraft(owner, true);
    return (original ? timiSyncFingerprintInput(original) : undefined) === originalDraftRaw && (latest ? timiSyncFingerprintInput(latest) : undefined) === pendingDraftRaw;
  })();
  // Equivalent migration only establishes lineage. A differing business field remains a real conflict.
  const equivalentUpgrade = (decision === "conflict" || decision === "keep" && equivalentDrafts) && stillFirstUpgrade() && equivalentLegacyWorkspace(local, data.state);
  if (decision === "conflict" && !equivalentUpgrade) {
    const base = journal.tab(owner);
    if (base && !blocked && !journal.resetPending(owner) && previousOwner === owner) {
      const outcome = await reconcilePersonalWorkspace(owner, data, base, local);
      if (outcome === "synced" || outcome === "pending") return true;
      if (outcome === "changed") return false;
    }
    freezePersonalSync(owner);
    return false;
  }
  if (decision === "push") {
    // The local snapshot descends from the exact remote baseline read by this tab.
    personalMigrationBase = undefined;
    personalBase = journal.tab(owner);
    personalReadyOwner = owner;
    lastSyncedFingerprint = "";
    return true;
  }
  const originalCloud = JSON.parse(JSON.stringify(data.state)) as SyncResponse;
  const resumeShared = decision === "pull" ? sharedSync.pauseForWorkspaceReplacement() : undefined;
  try {
    if (decision === "pull") {
      // Missing slices in a legacy/empty snapshot must not silently preserve
      // old personal records and upload them against the newer cloud version.
      emptyWorkspaceStores({ keepInbox: true });
      if (!applyCloudWorkspace(data.state, owner)) return false;
    }
    if (!equivalentUpgrade) persistWorkspaceStores();
    rememberCloudBaseline(data.state, owner);
    const normalized = buildCloudWorkspaceSnapshot({ persist: false });
    const normalizedRaw = workspaceFingerprint(normalized);
    const normalizedHash = await personalSyncFingerprint(normalized);
    if (authStore.currentUser?.id !== owner || workspaceFingerprint(buildCloudWorkspaceSnapshot({ persist: false })) !== normalizedRaw || timiSyncGate.active(owner)) return false;
    if (equivalentUpgrade && (normalizedRaw !== localRaw || !stillFirstUpgrade())) { freezePersonalSync(owner); return false; }
    try {
      acknowledgePersonalSync(owner, data.baseFingerprint, normalizedHash, !equivalentUpgrade, normalized, originalCloud);
      if (equivalentUpgrade) {
        if (equivalentDrafts) journal.clearDraft(owner);
        if (blocked) { journal.unblock(owner); personalBlocked.delete(owner); }
        personalMigrationBase = { owner, cloud: data.baseFingerprint, local: normalizedHash };
        if (workspaceReady.value && sharedSync.canTrackSharedBoards()) sharedSync.start();
      }
    } catch (error) { freezePersonalSync(owner); throw error; }
    // Keep the exact remote hash for future CAS; suppress a metadata-only migration POST.
    lastSyncedFingerprint = equivalentUpgrade || normalizedHash === data.baseFingerprint ? normalizedRaw : "";
    syncStatus.setState("synced");
    return true;
  } finally { resumeShared?.(); }
}

async function recoverPersonalSyncConflict() {
  const owner = authStore.currentUser?.id;
  if (!owner || !isPersonalBlocked(owner) || recoveringPersonalSync || timiSyncGate.active(owner)) return;
  recoveringPersonalSync = true;
  let resumeShared: (() => void) | undefined;
  try {
    const journal = personalJournal();
    const previousOwner = observedWorkspaceOwner(journal);
    const foreign = Boolean(previousOwner && previousOwner !== owner);
    if (!await confirm(foreign
      ? "Сохраним локальные данные предыдущего аккаунта в его отдельной резервной копии и загрузим текущий аккаунт. Продолжить?"
      : "Сохраним локальную резервную копию и загрузим актуальное состояние из облака. Автоматически объединять конфликтующие изменения небезопасно. Продолжить?",
      { confirmLabel: "Сохранить копию и загрузить" })) return;
    if (authStore.currentUser?.id !== owner || observedWorkspaceOwner(journal) !== previousOwner) return;
    const workspace = buildWorkspaceSnapshot();
    const fingerprint = workspaceFingerprint(workspace);
    const downloads: string[] = [];
    // Only the authenticated owner receives the portable backup. Preserve
    // foreign local data under its original owner without downloading it.
    if (foreign) journal.quarantine(previousOwner!, workspace);
    else {
      const backup = JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), data: {}, workspace });
      const key = "cof-personal-conflict-backup:" + owner + ":" + Date.now();
      localStorage.setItem(key, backup);
      if (localStorage.getItem(key) !== backup) throw new Error("Conflict backup could not be verified");
      downloads.push(backup);
    }
    const archived = journal.archives(owner);
    const seen = new Set(foreign ? [] : [fingerprint]);
    for (const entry of archived) {
      const record = JSON.parse(entry.backup) as { workspace: Record<string, unknown> };
      const archivedFingerprint = workspaceFingerprint(record.workspace);
      if (seen.has(archivedFingerprint)) continue;
      seen.add(archivedFingerprint);
      // A pending marker is not a permanent archive until verified here.
      downloads.push(entry.pending ? journal.preserveBackup(owner, record.workspace) : entry.backup);
    }
    const drafts = [journal.readDraft(owner), journal.readDraft(owner, true)];
    for (const frozenDraft of drafts) {
      if (!frozenDraft || seen.has(workspaceFingerprint(frozenDraft))) continue;
      seen.add(workspaceFingerprint(frozenDraft));
      downloads.push(journal.preserveBackup(owner, frozenDraft));
    }
    const data = await readPersonalCloud(owner);
    if (!(await authStore.verifySessionIdentity(owner)) || authStore.currentUser?.id !== owner ||
        timiSyncGate.active(owner) || workspaceFingerprint(buildWorkspaceSnapshot({ persist: false })) !== fingerprint) throw new Error("Workspace changed during reconciliation");
    if (observedWorkspaceOwner(journal) !== previousOwner) throw new Error("Local workspace owner changed during reconciliation");
    for (const [index, backup] of downloads.entries()) {
      const url = URL.createObjectURL(new Blob([backup], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url; link.download = `cof-conflict-backup-${index + 1}.json`; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    resumeShared = sharedSync.pauseForWorkspaceReplacement();
    emptyWorkspaceStores({ keepInbox: true, foreignWorkspace: foreign });
    if (!applyCloudWorkspace(data.state, owner)) throw new Error("Cloud workspace could not be loaded");
    persistWorkspaceStores();
    rememberCloudBaseline(data.state, owner);
    const normalized = buildCloudWorkspaceSnapshot({ persist: false });
    const raw = workspaceFingerprint(normalized);
    const hash = await personalSyncFingerprint(normalized);
    if (authStore.currentUser?.id !== owner || raw !== workspaceFingerprint(buildCloudWorkspaceSnapshot({ persist: false }))) throw new Error("Workspace changed during recovery");
    acknowledgePersonalSync(owner, data.baseFingerprint, hash, true, normalized);
    journal.clearReset(owner);
    journal.clearDraft(owner);
    journal.clearArchives(owner, archived);
    journal.clearRestore(owner);
    journal.unblock(owner);
    personalBlocked.delete(owner);
    lastSyncedFingerprint = raw;
    syncBackoffUntil = 0;
    syncStatus.setState("synced");
  } catch {
    syncStatus.setState("error");
    notifyPersonalSyncConflict();
  } finally { recoveringPersonalSync = false; resumeShared?.(); }
}

function rememberCloudBaseline(workspace: unknown, owner: string) {
  workspaceCollapseGuard.reset(owner, workspace);
}

async function handleCollapseRestore() {
  let resumeShared: (() => void) | undefined;
  try {
    const restoreUserId = authStore.currentUser?.id
    if (
      !restoreUserId ||
      !(await authStore.verifySessionIdentity(restoreUserId))
    ) {
      return
    }

    const journal = personalJournal();
    if (isPersonalBlocked(restoreUserId) || !personalBase || personalReadyOwner !== restoreUserId || syncInFlight) return;
    journal.markRestore(restoreUserId);
    const beforeRestore = buildWorkspaceSnapshot({ persist: false });
    const beforeRestoreFingerprint = workspaceFingerprint(beforeRestore);
    journal.preserveBackup(restoreUserId, beforeRestore);
    journal.saveDraft(restoreUserId, beforeRestore);
    const result = await backendFetch<{
      workspace: SyncResponse;
      baseFingerprint: string;
      exportedAt?: string;
    }>(getBackendUrl("/api/backup/restore"), {
      method: "POST",
      headers: { [SHARED_EXPECTED_ACCOUNT_HEADER]: restoreUserId },
      ...getBackendFetchOptions(),
      body: { userId: restoreUserId, baseFingerprint: personalBase.cloud },
    });
    if (!result?.workspace || !isSyncFingerprint(result.baseFingerprint) ||
        await personalSyncFingerprint(result.workspace) !== result.baseFingerprint) throw new Error("Backup restore returned an unverified workspace");
    if (!(await authStore.verifySessionIdentity(restoreUserId)) ||
        authStore.currentUser?.id !== restoreUserId ||
        workspaceFingerprint(buildWorkspaceSnapshot({ persist: false })) !== beforeRestoreFingerprint) {
      throw new Error("Cloud session or local workspace changed during backup restore");
    }
    resumeShared = sharedSync.pauseForWorkspaceReplacement();
    const cloudBeforeApply = JSON.parse(JSON.stringify(result.workspace));
    if (!applyCloudWorkspace(result.workspace, restoreUserId)) {
      throw new Error("Cloud account changed during backup restore");
    }
    persistWorkspaceStores();
    rememberCloudBaseline(cloudBeforeApply, restoreUserId);
    const restoredWorkspace = buildCloudWorkspaceSnapshot({ persist: false });
    const restoredFingerprint = workspaceFingerprint(restoredWorkspace);
    const restoredHash = await personalSyncFingerprint(restoredWorkspace);
    if (authStore.currentUser?.id !== restoreUserId || restoredFingerprint !== workspaceFingerprint(buildCloudWorkspaceSnapshot({ persist: false }))) throw new Error("Workspace changed during restore");
    acknowledgePersonalSync(restoreUserId, result.baseFingerprint, restoredHash, true, restoredWorkspace);
    journal.clearRestore(restoreUserId);
    journal.clearDraft(restoreUserId);
    lastSyncedFingerprint = restoredFingerprint;
    browserLog.info("sync", "Collapsed workspace restored from server backup", {
      tasks: tasksStore.tasks.length,
    });
    
    
    window.location.reload();
  } catch (error) {
    const owner = authStore.currentUser?.id;
    if (owner && personalJournal().restoring(owner)) freezePersonalSync(owner);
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
  } finally { resumeShared?.(); }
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
  try {
    const old = JSON.parse(localStorage.getItem("carbon-auth") || "null");
    if (old?.isAuthenticated === true && typeof old.currentUser?.id === "string") personalJournal().noteLegacyOwner(old.currentUser.id);
  } catch { /* a missing legacy identity is not proof of lineage */ }
  await authStore.init({ force: true });
  useNotificationsStore().startReminderTicker();
  browserLog.info("app", "Application started", {
    route: window.location.pathname,
    accessMode: accessStore.mode,
  });

  if (!navigator.onLine) syncStatus.setState("offline");

  const guardedOwner = authStore.currentUser?.id;
  const timiSyncPaused = Boolean(guardedOwner && timiSyncGate.active(guardedOwner));
  // Legacy ownerless flags are not authorization to erase this account.
  // An explicit cloud reset already saved an owner-scoped journal/CAS intent.
  if (import.meta.client) {
    sessionStorage.removeItem("cof-workspace-reset");
    consumeBackupImportFlag();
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
  } else {
    try {
      const initialSyncUserId = authStore.currentUser?.id;
      if (!initialSyncUserId) throw new Error("Cloud session has no user identity");
      const freshMarker = sessionStorage.getItem("cof-workspace-fresh") === "1";
      if (freshMarker) { sessionStorage.removeItem("cof-workspace-fresh"); stripDemoWorkspaceIfPresent(); }
      // A stale demo-exit marker is not authority to empty a real workspace.
      const freshWorkspace = freshMarker && localWorkspaceIsFresh();
      syncStatus.setState("syncing");
      if (await establishPersonalSync(initialSyncUserId, freshWorkspace)) {
        await pushToCloud();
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
  uiStore.resolveInitialNavigation(initialPath, route.fullPath, initialMobileAppRoute && isMobileViewportNow());
  workspaceReady.value = true;
  syncStatus.setRetry(() => {
    const owner = authStore.currentUser?.id;
    if (owner && timiSyncGate.blocked(owner)) void recoverTimiSyncConflict();
    else if (owner && isPersonalBlocked(owner)) void recoverPersonalSyncConflict();
    else void pushToCloud();
  });
  window.addEventListener("online", handleOnline);
  window.addEventListener("offline", handleOffline);
  window.addEventListener("focus", handleSyncFocus);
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
    void pollCloudSync();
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
  if (sharedSync.canTrackSharedBoards()) sharedSync.start();
  watch(
    () => [authStore.isAuthenticated, accessStore.isDemo, authStore.authMode, authStore.currentUser?.id] as const,
    () => {
      if (friendsApi.canUseFriends()) friendsApi.start();
      else friendsApi.stop();
      if (sharedSync.canTrackSharedBoards()) sharedSync.start();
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

async function pollCloudSync(): Promise<boolean> {
  // Signed-out and demo sessions do not need a background retry. Keep the
  // authenticated watchdog even when clean: not every persisted field emits
  // a subscribed mutation (e.g. settings and shallow graph edges).
  return canSyncToCloud() ? pushToCloud() : false;
}

async function pushToCloud(
  options: { intent?: "sync" | "reset" } = {},
): Promise<boolean> {
  let intent = options.intent ?? "sync";
  const guardOwner = authStore.currentUser?.id;
  if (guardOwner && (timiSyncGate.active(guardOwner) || recoveringPersonalSync)) return false;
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
    if (guardOwner && personalReadyOwner === guardOwner) rememberPendingPersonalDraft(guardOwner);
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

  if (isPersonalBlocked(requestUserId)) { freezePersonalSync(requestUserId); return false; }
  if (personalJournal().restoring(requestUserId)) return false;
  if (personalReadyOwner !== requestUserId || !personalBase) {
    if (syncInFlight) return false;
    syncInFlight = true;
    try {
      if (!await establishPersonalSync(requestUserId)) return false;
    } catch {
      syncBackoffUntil = Date.now() + 30_000;
      syncStatus.setState("error");
      return false;
    } finally { syncInFlight = false; }
  }
  if (!personalBase || personalReadyOwner !== requestUserId) return false;
  intent = personalJournal().resetPending(requestUserId) ? "reset" : intent;
  const baseline = personalBase.cloud;
  if (intent === "reset" && personalJournal().resetBaseline(requestUserId) !== baseline) {
    freezePersonalSync(requestUserId);
    return false;
  }

  branchesStore.flushActiveBoard();
  // Capture the serialized state once. A clean watchdog tick need not parse
  // the full workspace and then serialize it again merely to compare it.
  const fingerprint = JSON.stringify(buildCloudWorkspaceSnapshot({ persist: false }));
  if (authStore.currentUser?.id !== requestUserId) return false;
  if (
    intent === "sync" && fingerprint &&
    fingerprint === lastSyncedFingerprint
  ) {
    if (document.visibilityState === "hidden" || personalCloudRead.owner === requestUserId && Date.now() - personalCloudRead.at < PERSONAL_PULL_INTERVAL_MS) return true;
    syncInFlight = true;
    try {
      const base = personalBase;
      const data = await readPersonalCloud(requestUserId);
      if (authStore.currentUser?.id !== requestUserId || timiSyncGate.active(requestUserId)) return false;
      if (data.baseFingerprint === base.cloud && workspaceFingerprint(buildCloudWorkspaceSnapshot({ persist: false })) === fingerprint) {
        syncStatus.setState("synced");
        return true;
      }
      // A local edit may have occurred during GET; leave it queued rather than
      // overwriting it with the older clean snapshot.
      if (workspaceFingerprint(buildCloudWorkspaceSnapshot({ persist: false })) !== fingerprint) {
        syncQueued = true;
        return false;
      }
      const outcome = await reconcilePersonalWorkspace(requestUserId, data, base, JSON.parse(fingerprint));
      if (outcome === "conflict") freezePersonalSync(requestUserId);
      if (outcome === "pending" || outcome === "changed") syncQueued = true;
      return outcome === "synced";
    } catch {
      syncBackoffUntil = Date.now() + 30_000;
      syncStatus.setState(navigator.onLine ? "error" : "offline");
      return false;
    } finally {
      syncInFlight = false;
      if (syncQueued) { syncQueued = false; void syncToCloud(); }
    }
  }

  // Freeze exactly the captured state for both the warning and the request.
  const workspace = JSON.parse(fingerprint) as ReturnType<typeof buildCloudWorkspaceSnapshot>;
  // Journal a tab's unsent changes before transport. Another tab may update
  // shared localStorage while this tab is offline or waiting for the server.
  rememberPendingPersonalDraft(requestUserId);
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
    const outgoingHash = await personalSyncFingerprint(workspace);
    if (authStore.currentUser?.id !== requestUserId || personalReadyOwner !== requestUserId ||
        personalBase?.cloud !== baseline || timiSyncGate.active(requestUserId) || isPersonalBlocked(requestUserId)) return false;
    syncStatus.setState("syncing");
    browserLog.info("sync", "Sending cloud sync payload", { intent });
    const body = { userId: requestUserId, ...workspace, intent, baseFingerprint: baseline };
    let result: SyncPushResult | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        result = await backendFetch<SyncPushResult>(syncEndpoint, {
          method: "POST", ...getBackendFetchOptions(), retry: 0, timeout: 15_000, body,
        });
        break;
      } catch (error) {
        if (attempt || getSyncErrorStatus(error) === 409 || !navigator.onLine ||
            authStore.currentUser?.id !== requestUserId || timiSyncGate.active(requestUserId)) throw error;
        await new Promise(resolve => setTimeout(resolve, 1200));
        if (authStore.currentUser?.id !== requestUserId || timiSyncGate.active(requestUserId) ||
            isPersonalBlocked(requestUserId)) return false;
      }
    }
    // An older ordinary response must not restore a full workspace over an
    // optimistic tagged mutation that started while it was in flight.
    if (authStore.currentUser?.id !== requestUserId || timiSyncGate.active(requestUserId)) return false;
    if (result?.persisted === false && result.reason === "blocked-empty-overwrite") {
      freezePersonalSync(requestUserId);
      return false;
    }
    // A legacy server that ignores the baseline cannot acknowledge protocol v2.
    if (result?.persisted !== true || result.baseFingerprint !== outgoingHash) {
      freezePersonalSync(requestUserId);
      return false;
    }
    acknowledgePersonalSync(requestUserId, outgoingHash, outgoingHash, true, workspace);
    if (intent === "reset") personalJournal().clearReset(requestUserId);
    if (workspaceFingerprint(buildCloudWorkspaceSnapshot({ persist: false })) === fingerprint) personalJournal().clearDraft(requestUserId);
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
    if (authStore.currentUser?.id !== requestUserId || timiSyncGate.active(requestUserId)) return false;
    if (getSyncErrorStatus(error) === 409) {
      if (intent === "reset" || !personalBase) { freezePersonalSync(requestUserId); return false; }
      try {
        const base = personalBase;
        const data = await readPersonalCloud(requestUserId);
        if (authStore.currentUser?.id !== requestUserId || timiSyncGate.active(requestUserId)) return false;
        const current = JSON.parse(workspaceFingerprint(buildCloudWorkspaceSnapshot({ persist: false }))) as SyncResponse;
        // A 409 with the same baseline is not a stale-parent race. Avoid an
        // immediate retry loop if the server refuses for a different reason.
        if (data.baseFingerprint === base.cloud && !samePersonalWorkspace(current, data.state)) {
          syncBackoffUntil = Date.now() + 30_000;
          syncStatus.setState("error");
          return false;
        }
        const outcome = await reconcilePersonalWorkspace(requestUserId, data, base, current);
        if (outcome === "conflict") freezePersonalSync(requestUserId);
        else if (outcome === "pending" || outcome === "changed") syncQueued = true;
        return outcome === "synced";
      } catch {
        // Temporary read failure after a refused write is not evidence that
        // the local draft conflicts. Retry with backoff and unchanged CAS.
        syncBackoffUntil = Date.now() + 30_000;
        syncStatus.setState(navigator.onLine ? "error" : "offline");
        return false;
      }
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
  if (!valid() || !workspaceReady.value || !canSyncToCloud() || !globalThis.crypto?.subtle || isPersonalBlocked(owner) || personalJournal().restoring(owner) || personalReadyOwner !== owner) return undefined;
  branchesStore.flushActiveBoard();
  const canonical = timiSyncFingerprintInput(buildCloudWorkspaceSnapshot({ persist: false }));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  // No pre-sync to force a match; the server checks the frozen local baseline
  // against the pre-proposal canonical cloud state. Reject any local drift too.
  branchesStore.flushActiveBoard();
  if (!valid() || isPersonalBlocked(owner) || personalReadyOwner !== owner || canonical !== timiSyncFingerprintInput(buildCloudWorkspaceSnapshot({ persist: false }))) return undefined;
  const localHash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  // The initial migration proved these exact raw snapshots equal in all business fields.
  // The receipt still verifies the actual remote hash and CAS rejects any subsequent peer write.
  const migration = personalMigrationBase;
  if (migration?.owner === owner && migration.local === localHash && personalBase?.cloud === migration.cloud && personalBase.local === migration.local) return migration.cloud;
  return localHash;
}

async function publishTimiWorkspace(owner: string, requestId: string, baseFingerprint: string): Promise<TimiSyncResult> {
  const valid = () => authStore.currentUser?.id === owner && timiSyncGate.requestId(owner) === requestId;
  if (!valid() || !canSyncToCloud() || !navigator.onLine) return 'unavailable';
  branchesStore.flushActiveBoard();
  const frozen = JSON.parse(JSON.stringify(buildCloudWorkspaceSnapshot({ persist: false }))) as ReturnType<typeof buildCloudWorkspaceSnapshot>;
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
        const outgoingHash = await personalSyncFingerprint(frozen);
        if (!valid()) return 'unavailable';
        acknowledgePersonalSync(owner, outgoingHash, outgoingHash, true, frozen);
        if (workspaceFingerprint(buildCloudWorkspaceSnapshot({ persist: false })) === fingerprint) personalJournal().clearDraft(owner);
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
  let resumeShared: (() => void) | undefined;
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
    const cloud = await readPersonalCloud(owner);
    const data = cloud.state;
    branchesStore.flushActiveBoard();
    if (authStore.currentUser?.id !== owner || timiSyncGate.requestId(owner) !== requestId ||
        workspaceFingerprint(buildWorkspaceSnapshot({ persist: false })) !== fingerprint ||
        !(await authStore.verifySessionIdentity(owner))) throw new Error('Workspace changed during reconciliation');
    // Identity verification itself is asynchronous; recapture before replacing.
    branchesStore.flushActiveBoard();
    if (authStore.currentUser?.id !== owner || workspaceFingerprint(buildWorkspaceSnapshot({ persist: false })) !== fingerprint ||
        !data || !data.tasks || !data.branches) throw new Error('Cloud workspace incomplete or local data changed');
    resumeShared = sharedSync.pauseForWorkspaceReplacement();
    const cloudBeforeApply = JSON.parse(JSON.stringify(data));
    if (!applyCloudWorkspace(data, owner)) throw new Error('Cloud workspace was not loaded');
    persistWorkspaceStores();
    rememberCloudBaseline(cloudBeforeApply, owner);
    const normalized = buildCloudWorkspaceSnapshot({ persist: false });
    const normalizedRaw = workspaceFingerprint(normalized);
    const normalizedHash = await personalSyncFingerprint(normalized);
    if (authStore.currentUser?.id !== owner || workspaceFingerprint(buildCloudWorkspaceSnapshot({ persist: false })) !== normalizedRaw) throw new Error('Workspace changed during reconciliation');
    acknowledgePersonalSync(owner, cloud.baseFingerprint, normalizedHash, true, normalized);
    lastSyncedFingerprint = normalizedRaw;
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
  } finally { recoveringTimiSync = false; resumeShared?.(); }
}

const unregisterTimiPublisher = timiSyncGate.register(publishTimiWorkspace, captureTimiBaseline);
const syncToCloud = useDebounceFn(() => void pushToCloud(), 2000);

onUnmounted(() => {
  unregisterTimiPublisher();
  window.removeEventListener("pagehide", autoBackupOnPageHide);
  window.removeEventListener("online", handleOnline);
  window.removeEventListener("offline", handleOffline);
  window.removeEventListener("focus", handleSyncFocus);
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
  syncBackoffUntil = 0;
  personalCloudRead = { owner: "", at: 0 };
  void syncToCloud();
}

function handleSyncFocus() {
  if (!canSyncToCloud() || !navigator.onLine || Date.now() - personalCloudRead.at < 2_000) return;
  personalCloudRead = { owner: "", at: 0 };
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
  dailyResetTimer = window.setTimeout(() => {
    tasksStore.resetDailyTasks();
    pruneExpiredTaskRecords();
    scheduleNextReset();
  }, millisecondsUntilDailyReset());
}


function rememberPendingPersonalDraft(owner: string) {
  try {
    const journal = personalJournal();
    if (journal.owner() !== owner || isPersonalBlocked(owner) && personalReadyOwner !== owner) return;
    if (workspaceFingerprint(buildCloudWorkspaceSnapshot({ persist: false })) !== lastSyncedFingerprint) {
      journal.saveDraft(owner, buildWorkspaceSnapshot({ persist: false }));
    }
  } catch {
    // Do not falsely acknowledge a failed local journal. The live stores
    // retain the edit and server CAS still prevents a stale overwrite.
    browserLog.warn("sync", "Could not preserve a tab's pending draft");
  }
}

function autoBackupOnPageHide(event: PageTransitionEvent) {
  if (event.persisted) return;
  const owner = authStore.currentUser?.id;
  if (!accessStore.isDemo && settingsStore.autoBackup && owner && personalReadyOwner === owner && !timiSyncGate.active(owner)) {
    try { if (saveAutoBackup(owner)) settingsStore.recordBackup(); } catch { /* local journal still gets a chance */ }
  }
  if (owner && canSyncToCloud()) rememberPendingPersonalDraft(owner);
}
</script>
