# Frontend Architecture

<cite>
**Referenced Files in This Document**
- [README.md](file://README.md)
- [nuxt.config.ts](file://nuxt.config.ts)
- [app.vue](file://app.vue)
- [stores/tasks.store.ts](file://stores/tasks.store.ts)
- [stores/branches.store.ts](file://stores/branches.store.ts)
- [stores/auth.store.ts](file://stores/auth.store.ts)
- [stores/ai.store.ts](file://stores/ai.store.ts)
- [stores/settings.store.ts](file://stores/settings.store.ts)
- [composables/useAiAgent.ts](file://composables/useAiAgent.ts)
- [composables/useTaskActions.ts](file://composables/useTaskActions.ts)
- [composables/useBoardClipboard.ts](file://composables/useBoardClipboard.ts)
</cite>

## Table of Contents
1. [Introduction](#introduction)
2. [Project Structure](#project-structure)
3. [Core Components](#core-components)
4. [Architecture Overview](#architecture-overview)
5. [Detailed Component Analysis](#detailed-component-analysis)
6. [Dependency Analysis](#dependency-analysis)
7. [Performance Considerations](#performance-considerations)
8. [Troubleshooting Guide](#troubleshooting-guide)
9. [Conclusion](#conclusion)
10. [Appendices](#appendices)

## Introduction
Carbon Core is a Nuxt 3 and Vue 3 application for managing tasks, habits, goals, focus sessions, rewards, analytics, and collaborative boards. The frontend follows a feature-based component layout under `components`, domain state through Pinia stores under `stores`, reusable business logic through composables under `composables`, and route-level composition under `pages`. Global styling uses SCSS with design tokens, mixins, and responsive variables. Authentication, cloud sync, AI agent interactions, board graph editing, task lifecycle, and settings are the primary architectural concerns.

The application is primarily client-rendered, with selected public routes prerendered for SEO. Persistent client state is managed by Pinia with persistence enabled for several stores.

**Section sources**
- [README.md:1-13](file://README.md#L1-L13)
- [README.md:55-70](file://README.md#L55-L70)
- [README.md:82-91](file://README.md#L82-L91)
- [nuxt.config.ts:41-56](file://nuxt.config.ts#L41-L56)
- [nuxt.config.ts:93-119](file://nuxt.config.ts#L93-L119)

## Project Structure
The frontend is organized into clear layers:

- **Pages**: Route-level composition and metadata. Public pages such as onboarding, roadmap, support, privacy, and terms are server-side rendered or prerendered; authenticated product routes remain client-only.
- **Components**: Feature-scoped UI components grouped by area:
  - `ai`: AI agent panels, dock, composer, threads, results, and board integration.
  - `analytics`: Analytics panel and chart widgets.
  - `auth`: Authentication panels and turnstile integration.
  - `base`: Global shell, header, navbar, launch screen, loading overlay, toast container, cursor, and shared surfaces.
  - `branch`: Board controls, tabs, presence layer, context menu, branch/milestone nodes, mobile view, and editor modals.
  - `dashboard`: Dashboard overview components.
  - `focus`: Focus session panel.
  - `friends`: Friends collaboration panels and access modal.
  - `guided`: Guided tour overlay.
  - `profile`: Profile panel.
  - `settings`: Settings panel and tag manager.
  - `task`: Task cards, forms, lists, sections, toolbar, and board island.
  - `ui`: Reusable primitives, forms, feedback, navigation, and overlays.
- **Stores**: Domain state boundaries including tasks, branches, auth, AI, settings, user, tags, rewards, notifications, guided tour, access, and UI state.
- **Composables**: Reusable logic such as AI agent orchestration, task actions, board clipboard, analytics, auto layout, feedback, friends, header sheet, hero glow, launch gate, mobile layout, notification, roadmap, shared board sync, sync status, and task filters.
- **Assets**: SCSS tokens, fonts, reset, global styles, mixins, and variables.
- **Plugins**: Client-only runtime plugins for drag scroll, feedback, Metrika consent, persistence, and tooltips.
- **Server API**: Backend endpoints for authentication, boards, friends, subscription, backup, sync, health, and AI actions.

```mermaid
graph TB
Pages["pages<br/>Route-level composition"]
Components["components<br/>Feature-based UI"]
Stores["stores<br/>Pinia domain state"]
Composables["composables<br/>Reusable business logic"]
Assets["assets/styles<br/>SCSS tokens and mixins"]
Plugins["plugins<br/>Client runtime plugins"]
ServerAPI["server/api<br/>Backend endpoints"]
Pages --> Components
Components --> Stores
Components --> Composables
Composables --> Stores
Components --> Assets
Pages --> Plugins
Components --> ServerAPI
Composables --> ServerAPI
```

**Diagram sources**
- [nuxt.config.ts:52-56](file://nuxt.config.ts#L52-L56)
- [nuxt.config.ts:93-119](file://nuxt.config.ts#L93-L119)
- [README.md:55-70](file://README.md#L55-L70)

**Section sources**
- [README.md:55-70](file://README.md#L55-L70)
- [nuxt.config.ts:41-56](file://nuxt.config.ts#L41-L56)
- [nuxt.config.ts:93-119](file://nuxt.config.ts#L93-L119)

## Core Components
This section documents the most important frontend building blocks:

- **Application root (`app.vue`)**: Initializes stores, sets up cloud sync, handles online/offline events, manages workspace collapse detection, performs initial sync, schedules daily resets, and wires background backups. It composes global UI elements like launch screen, loading overlay, confirm dialog, custom cursor, and Nuxt layout/page rendering.
- **Tasks store (`tasks.store.ts`)**: Owns task CRUD, completion history, deletion TTL, archive/reopen flows, habit handling, league points updates, tag resolution, shared task merging, and completion log reconciliation.
- **Branches store (`branches.store.ts`)**: Owns board graph state, branch and milestone management, edge normalization, port handling, reachability analysis, shared board synchronization, and task-link collection.
- **Auth store (`auth.store.ts`)**: Manages local and cloud authentication, session refresh, registration/login/email verification, profile updates, account deletion, and subscription snapshot propagation to access state.
- **AI store (`ai.store.ts`)**: Manages chat list, active chat, memory entries, pending/applying status, and legacy hydration.
- **Settings store (`settings.store.ts`)**: Manages theme mode, accent color, animations, sound/haptics/notifications, UI density, background mode/intensity, board layout preferences, and runtime application of CSS classes and CSS variables.

These components follow consistent patterns:
- State is exposed as reactive refs.
- Mutations are explicit functions rather than direct state assignment from components.
- Persistence is configured per store where appropriate.
- Cross-store dependencies are resolved inside store methods using other stores.

**Section sources**
- [app.vue:1-11](file://app.vue#L1-L11)
- [app.vue:51-78](file://app.vue#L51-L78)
- [app.vue:355-471](file://app.vue#L355-L471)
- [app.vue:554-669](file://app.vue#L554-L669)
- [stores/tasks.store.ts:37-530](file://stores/tasks.store.ts#L37-L530)
- [stores/branches.store.ts:172-800](file://stores/branches.store.ts#L172-L800)
- [stores/auth.store.ts:91-682](file://stores/auth.store.ts#L91-L682)
- [stores/ai.store.ts:25-173](file://stores/ai.store.ts#L25-L173)
- [stores/settings.store.ts:10-381](file://stores/settings.store.ts#L10-L381)

## Architecture Overview
The Carbon Core frontend architecture separates presentation, state, and orchestration:

- **Presentation layer**: Vue components under `components` compose UI based on props, slots, events, and reactive store state.
- **State layer**: Pinia stores own domain data and mutations. Stores may call each other to maintain consistency across domains.
- **Orchestration layer**: Composables encapsulate cross-cutting workflows that combine multiple stores, backend calls, and UI feedback.
- **Routing layer**: Nuxt pages compose stores and composables for route-specific behavior.
- **Persistence layer**: Pinia persistence plus localStorage/local storage wrappers keep settings, tasks, AI chats, and auth state available after reload.
- **Sync layer**: `app.vue` coordinates cloud sync, offline detection, workspace collapse protection, and periodic push operations.

```mermaid
graph TB
AppRoot["app.vue<br/>App bootstrap and sync"]
TasksStore["tasks.store.ts<br/>Tasks, habits, history"]
BranchesStore["branches.store.ts<br/>Boards, branches, milestones, edges"]
AuthStore["auth.store.ts<br/>Authentication and session"]
AiStore["ai.store.ts<br/>Chats and memory"]
SettingsStore["settings.store.ts<br/>Theme, UI, board preferences"]
UseAiAgent["useAiAgent.ts<br/>AI request and apply flow"]
UseTaskActions["useTaskActions.ts<br/>Task save/toggle/archive"]
UseBoardClipboard["useBoardClipboard.ts<br/>Copy/paste board fragments"]
ServerApi["server/api<br/>Auth, sync, AI, boards, friends"]
AppRoot --> TasksStore
AppRoot --> BranchesStore
AppRoot --> AuthStore
AppRoot --> AiStore
AppRoot --> SettingsStore
UseAiAgent --> AiStore
UseAiAgent --> TasksStore
UseAiAgent --> BranchesStore
UseAiAgent --> SettingsStore
UseAiAgent --> ServerApi
UseTaskActions --> TasksStore
UseTaskActions --> BranchesStore
UseBoardClipboard --> BranchesStore
```

**Diagram sources**
- [app.vue:51-78](file://app.vue#L51-L78)
- [app.vue:355-471](file://app.vue#L355-L471)
- [stores/tasks.store.ts:37-530](file://stores/tasks.store.ts#L37-L530)
- [stores/branches.store.ts:172-800](file://stores/branches.store.ts#L172-L800)
- [stores/auth.store.ts:91-682](file://stores/auth.store.ts#L91-L682)
- [stores/ai.store.ts:25-173](file://stores/ai.store.ts#L25-L173)
- [stores/settings.store.ts:10-381](file://stores/settings.store.ts#L10-L381)
- [composables/useAiAgent.ts:39-187](file://composables/useAiAgent.ts#L39-L187)
- [composables/useTaskActions.ts:17-99](file://composables/useTaskActions.ts#L17-L99)
- [composables/useBoardClipboard.ts:81-190](file://composables/useBoardClipboard.ts#L81-L190)

## Detailed Component Analysis

### Application Root and Cloud Sync
`app.vue` is the application entry point. It initializes settings and auth, sets up network listeners, seeds demo data when needed, requests an initial cloud sync, subscribes to store changes, schedules periodic sync, and handles page hide backups. It also detects workspace collapse and offers restoration from server backup.

Key responsibilities:
- Initialize stores and readiness gates.
- Determine whether cloud sync is allowed.
- Request initial sync payload and apply it to stores.
- Debounce and deduplicate sync pushes.
- Handle offline/online transitions.
- Warn and restore when workspace data collapses unexpectedly.
- Schedule daily task resets and prune expired records.

```mermaid
sequenceDiagram
participant App as "app.vue"
participant Settings as "settings.store.ts"
participant Auth as "auth.store.ts"
participant SyncStatus as "sync status"
participant Server as "server/api/sync"
participant Tasks as "tasks.store.ts"
participant Branches as "branches.store.ts"
App->>Settings : init()
App->>Auth : init()
App->>SyncStatus : setRetry(pushToCloud)
App->>Server : GET /api/sync?userId
Server-->>App : workspace snapshot
App->>Tasks : sanitizeLoadedTasks()
App->>Branches : replaceBoardsFromSync()
App->>Branches : hydrateBoardsAfterSync()
App->>Server : POST /api/sync (initial push)
Server-->>App : persisted result
App->>SyncStatus : setState("synced")
```

**Diagram sources**
- [app.vue:355-471](file://app.vue#L355-L471)
- [app.vue:554-669](file://app.vue#L554-L669)
- [stores/tasks.store.ts:223-232](file://stores/tasks.store.ts#L223-L232)
- [stores/branches.store.ts:258-287](file://stores/branches.store.ts#L258-L287)

**Section sources**
- [app.vue:51-78](file://app.vue#L51-L78)
- [app.vue:355-471](file://app.vue#L355-L471)
- [app.vue:554-669](file://app.vue#L554-L669)
- [app.vue:717-723](file://app.vue#L717-L723)

### Tasks Store
The tasks store owns the task graph, completion history, deletion and completion TTLs, archive/reopen flows, habit rules, league point updates, tag resolution, shared task merging, and completion log reconciliation.

Important behaviors:
- Adding a task validates type limits and archived state.
- Completing a habit marks last completion date and grants league points.
- Completing non-habit tasks updates completion stats and may trigger reward confirmation.
- Deleting tasks moves them to deleted history with TTL.
- Reopening a completed task reverses completion stats and logs.
- Shared tasks are merged with timestamp-based conflict resolution.
- Completion stats are reconciled against both history and completion logs.

```mermaid
flowchart TD
Start(["completeTask(id)"]) --> FindTask["Find task by id"]
FindTask --> Exists{"Task exists and not archived?"}
Exists --> |No| End(["Return"])
Exists --> |Yes| IsHabit{"Type is HABIT?"}
IsHabit --> |Yes| HabitFlow["Mark lastCompletedAt<br/>Increment league points<br/>Refresh milestones"]
IsHabit --> |No| AlreadyDone{"Already done?"}
AlreadyDone --> |Yes| End
AlreadyDone --> |No| MarkDone["Set done/completedAt/updatedAt"]
MarkDone --> LeagueGain["Add league points"]
LeagueGain --> RewardCheck{"Purchase reward?"}
RewardCheck --> |Yes| ConfirmReward["Confirm purchase reward"]
RewardCheck --> |No| Milestones["Refresh milestones"]
ConfirmReward --> Milestones
Milestones --> End
```

**Diagram sources**
- [stores/tasks.store.ts:131-183](file://stores/tasks.store.ts#L131-L183)

**Section sources**
- [stores/tasks.store.ts:37-530](file://stores/tasks.store.ts#L37-L530)

### Branches Store
The branches store manages the goal board graph. It owns boards, branches, milestones, edges, active board binding, edge normalization, port handling, reachability queries, shared board updates, and task-link collection.

Important behaviors:
- Binding an active board synchronizes live branches and edges with the persisted board document.
- Edge ports are normalized to a stable handle format and computed from node positions when possible.
- Reachability helpers compute connected milestones and related nodes.
- Shared boards merge remote task links and update local task references.
- Cleanup removes dangling edges and normalizes board ordering/status.

```mermaid
classDiagram
class BranchesStore {
+boards
+activeBoardId
+branches
+edges
+flushActiveBoard()
+bindBoard(board)
+setActiveBoard(boardId)
+normalizeEdgePorts(edge)
+collectReachableNodeIds(startId)
+collectRelatedMilestoneIds(startIds)
+applyRemoteBoard(doc, opts)
+upsertSharedBoard(doc)
}
```

**Diagram sources**
- [stores/branches.store.ts:172-800](file://stores/branches.store.ts#L172-L800)

**Section sources**
- [stores/branches.store.ts:172-800](file://stores/branches.store.ts#L172-L800)

### Auth Store
The auth store manages authentication across local and cloud modes. It persists session state, refreshes sessions, registers users, logs in, verifies email, updates profiles, deletes accounts, and propagates subscription snapshots to access state.

Important behaviors:
- Session initialization checks the server session and falls back gracefully when unavailable.
- Registration and login return structured results with error messages mapped from HTTP status codes.
- Local mode stores users in localStorage with hashed passwords.
- Cloud mode calls `/api/auth/*` endpoints and applies server user data.
- Logout clears local session and notifies the server.

```mermaid
sequenceDiagram
participant Component as "Component"
participant Auth as "auth.store.ts"
participant Server as "server/api/auth"
Component->>Auth : register(email, password, name, mode)
Auth->>Server : POST /api/auth/register
Server-->>Auth : user + subscription
Auth->>Auth : applyServerUser()
Auth-->>Component : success result
Component->>Auth : login(email, password, mode)
Auth->>Server : POST /api/auth/login
Server-->>Auth : user + subscription
Auth->>Auth : applyServerUser()
Auth-->>Component : success result
```

**Diagram sources**
- [stores/auth.store.ts:256-386](file://stores/auth.store.ts#L256-L386)
- [stores/auth.store.ts:388-471](file://stores/auth.store.ts#L388-L471)

**Section sources**
- [stores/auth.store.ts:91-682](file://stores/auth.store.ts#L91-L682)

### AI Store and AI Agent Composable
The AI store maintains chat history, active chat selection, memory entries, and pending/applying status. The `useAiAgent` composable orchestrates AI requests by collecting a client snapshot of tasks, branches, edges, tags, rewards, progress, settings, memory, and board context, then calling the AI action endpoint and applying returned operations.

Important behaviors:
- `collectSnapshot` builds a lightweight representation of current workspace state for the AI model.
- `ask` sends a request, tracks pending status, applies operations, remembers results, and navigates to the board when board-related operations occur.
- Errors are converted into user-facing messages.
- Chat memory is limited and titles are derived from requests.

```mermaid
sequenceDiagram
participant UI as "AI UI"
participant Agent as "useAiAgent.ts"
participant AiStore as "ai.store.ts"
participant Server as "server/api/ai"
UI->>Agent : ask(request)
Agent->>AiStore : ensureActiveChat()
Agent->>AiStore : setStatus('thinking')
Agent->>Agent : collectSnapshot()
Agent->>Server : POST /api/ai/act
Server-->>Agent : operations + message
Agent->>Agent : applyAiOperations(operations)
Agent->>AiStore : remember({request, message, applied, links})
Agent->>UiStore : setActiveNav('board') if board ops
Agent-->>UI : result
```

**Diagram sources**
- [composables/useAiAgent.ts:39-187](file://composables/useAiAgent.ts#L39-L187)
- [stores/ai.store.ts:25-173](file://stores/ai.store.ts#L25-L173)

**Section sources**
- [stores/ai.store.ts:25-173](file://stores/ai.store.ts#L25-L173)
- [composables/useAiAgent.ts:39-187](file://composables/useAiAgent.ts#L39-L187)

### Task Actions Composable
`useTaskActions` provides high-level task operations used by task forms and lists. It saves new or edited tasks, toggles completion, removes tasks, and archives tasks. It integrates with notifications, guided tours, haptic feedback, and shared board sync.

Important behaviors:
- Saving a task delegates mutation to the tasks store and optionally creates a branch linked to the task.
- Toggling a task triggers guided tour actions and feedback when a task is completed.
- Removing and archiving tasks delegate to the tasks store.

```mermaid
flowchart TD
Save["saveTask(data, options)"] --> Editing{"Editing existing task?"}
Editing --> |Yes| Update["updateTask(id, data)"]
Editing --> |No| Add["addTask(cleanData)"]
Add --> Created{"Task created?"}
Created --> |No| Limit["Show limit warning"]
Created --> |Yes| BranchOption{"createBranch and not HABIT?"}
BranchOption --> |Yes| CreateBranch["Create branch and link task"]
BranchOption --> |No| LinkBoard["Link task to active board"]
Update --> Done(["Return true"])
Limit --> Done
CreateBranch --> Done
LinkBoard --> Done
```

**Diagram sources**
- [composables/useTaskActions.ts:17-99](file://composables/useTaskActions.ts#L17-L99)

**Section sources**
- [composables/useTaskActions.ts:17-99](file://composables/useTaskActions.ts#L17-L99)

### Board Clipboard Composable
`useBoardClipboard` provides copy/paste functionality for board fragments. It supports copying a single branch with its internal edges or copying selected milestones with their edges. Pasting remaps IDs, offsets positions, and inserts nodes into the branches store.

Important behaviors:
- Copying validates selection and extracts relevant edges.
- Pasting remaps IDs to avoid collisions and shifts positions by a fixed offset.
- Feedback informs the user about copied/pasted items.

```mermaid
flowchart TD
Start(["copySelection(selectedIds)"]) --> Validate{"Any valid ids?"}
Validate --> |No| WarnEmpty["Warning: select branch or milestone"]
Validate --> |Yes| SingleBranch{"Exactly one branch?"}
SingleBranch --> |Yes| CopyBranch["Clone branch + internal edges"]
SingleBranch --> |No| CollectMilestones["Collect selected milestones"]
CollectMilestones --> HasMilestones{"Any milestones?"}
HasMilestones --> |No| WarnNothing["Warning: copy branch or milestones"]
HasMilestones --> |Yes| CopyMilestones["Clone milestones + edges"]
CopyBranch --> Success["Success feedback"]
CopyMilestones --> Success
WarnEmpty --> End(["Return false"])
WarnNothing --> End
Success --> End(["Return true"])
```

**Diagram sources**
- [composables/useBoardClipboard.ts:81-190](file://composables/useBoardClipboard.ts#L81-L190)

**Section sources**
- [composables/useBoardClipboard.ts:81-190](file://composables/useBoardClipboard.ts#L81-L190)

### Settings Store
The settings store centralizes theme, accent color, animation, sound, haptics, notifications, UI density, background mode/intensity, and board layout preferences. It applies runtime settings to the DOM by toggling CSS classes and setting CSS variables.

Important behaviors:
- Theme mode supports dark, light, system, and schedule modes.
- Accent color resolution computes final values and updates CSS variables.
- Animations toggle a global class and adjust transition duration.
- UI preferences apply compact mode, top stats visibility, background mode, and custom background image.
- Settings are hydrated from localStorage and applied after persistence is ready.

```mermaid
flowchart TD
Init["init()"] --> Hydrate["hydratePersistedSettings()"]
Hydrate --> Apply["applyRuntimeSettings()"]
Apply --> Theme["resolveTheme() + applyTheme()"]
Apply --> Accent["applyAccentColor()"]
Apply --> Animations["applyAnimations()"]
Apply --> UiPrefs["applyUiPreferences()"]
UiPrefs --> Classes["Toggle .compact-ui, .hide-top-stats"]
UiPrefs --> DataAttrs["Set backgroundMode/backgroundIntensity"]
UiPrefs --> CustomBg["Set --custom-bg-image"]
```

**Diagram sources**
- [stores/settings.store.ts:298-307](file://stores/settings.store.ts#L298-L307)
- [stores/settings.store.ts:231-243](file://stores/settings.store.ts#L231-L243)
- [stores/settings.store.ts:45-135](file://stores/settings.store.ts#L45-L135)

**Section sources**
- [stores/settings.store.ts:10-381](file://stores/settings.store.ts#L10-L381)

## Dependency Analysis
The frontend has clear dependency directions:

- Components depend on stores and composables but should avoid direct domain mutations outside stores.
- Composables depend on stores and sometimes call server APIs.
- Stores may depend on other stores for cross-domain consistency.
- `app.vue` depends on all major stores and orchestrates lifecycle and sync.

```mermaid
graph LR
Components["components/*"] --> Stores["stores/*"]
Components --> Composables["composables/*"]
Composables --> Stores
Composables --> ServerAPI["server/api/*"]
AppVue["app.vue"] --> Stores
AppVue --> Composables
AppVue --> ServerAPI
```

**Diagram sources**
- [app.vue:51-78](file://app.vue#L51-L78)
- [composables/useAiAgent.ts:39-187](file://composables/useAiAgent.ts#L39-L187)
- [composables/useTaskActions.ts:17-99](file://composables/useTaskActions.ts#L17-L99)
- [composables/useBoardClipboard.ts:81-190](file://composables/useBoardClipboard.ts#L81-L190)

**Section sources**
- [app.vue:51-78](file://app.vue#L51-L78)
- [composables/useAiAgent.ts:39-187](file://composables/useAiAgent.ts#L39-L187)
- [composables/useTaskActions.ts:17-99](file://composables/useTaskActions.ts#L17-L99)
- [composables/useBoardClipboard.ts:81-190](file://composables/useBoardClipboard.ts#L81-L190)

## Performance Considerations
- Prefer store mutations over direct state writes to keep reactivity predictable and traceable.
- Use composables for complex workflows that touch multiple stores to avoid duplicated logic in components.
- Avoid heavy computations in render paths; move calculations into stores or computed properties.
- Keep component props minimal and derive display data in components or composables when necessary.
- Use debounced sync and deduplicated payloads to reduce network pressure.
- Persist only necessary fields; exclude transient UI state from persistent store snapshots.
- Leverage shallow refs for large structures that do not need deep reactivity, as seen with board edges.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and where to look:

- **Cloud sync fails or shows offline**: Check `app.vue` sync status handling, network listeners, and `pushToCloud` retry/backoff logic.
- **Workspace collapsed after sync**: Review collapse detection, baseline counts, and backup restore flow in `app.vue`.
- **Tasks disappear or incomplete history**: Inspect `tasks.store.ts` pruning, sanitization, completion log reconciliation, and shared task merging.
- **Board edges misaligned**: Check `branches.store.ts` edge normalization, port handling, and position-based recomputation.
- **Authentication stuck or session lost**: Review `auth.store.ts` session initialization, refresh, logout, and error mapping.
- **AI agent does not apply changes**: Verify `useAiAgent.ts` snapshot collection, operation application, and AI store memory updates.
- **Settings not applied**: Ensure `settings.store.ts` hydration and runtime application run after persistence is ready.

**Section sources**
- [app.vue:554-669](file://app.vue#L554-L669)
- [stores/tasks.store.ts:223-232](file://stores/tasks.store.ts#L223-L232)
- [stores/branches.store.ts:562-631](file://stores/branches.store.ts#L562-L631)
- [stores/auth.store.ts:186-225](file://stores/auth.store.ts#L186-L225)
- [composables/useAiAgent.ts:121-170](file://composables/useAiAgent.ts#L121-L170)
- [stores/settings.store.ts:298-307](file://stores/settings.store.ts#L298-L307)

## Conclusion
Carbon Core’s frontend architecture emphasizes separation of concerns: feature-based components, domain-focused Pinia stores, reusable composables, and a clear application bootstrap layer. The system balances client-side responsiveness with cloud persistence, AI-assisted workflow automation, and robust board graph editing. Following the established patterns—store-owned mutations, composable orchestration, and token-driven styling—keeps the codebase maintainable and scalable as new features are added.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Styling System Guidelines
- Use SCSS tokens, mixins, and variables instead of ad hoc constants.
- Apply theme classes and CSS variables through the settings store.
- Follow responsive breakpoints defined in the global SCSS setup.
- Keep component styles scoped and rely on shared design tokens for consistency.

**Section sources**
- [nuxt.config.ts:138-145](file://nuxt.config.ts#L138-L145)
- [README.md:6-12](file://README.md#L6-L12)

### Creating New Components
Recommended pattern:
- Place feature-specific UI under the corresponding folder in `components`.
- Keep reusable primitives under `components/ui`.
- Do not put domain mutations directly in components; use stores or composables.
- Accept props for configuration, emit events for user actions, and use slots for flexible composition.
- Derive display data from reactive store state or composables.
- Test critical workflows through composables and stores rather than coupling tests to UI details.

[No sources needed since this section provides general guidance]