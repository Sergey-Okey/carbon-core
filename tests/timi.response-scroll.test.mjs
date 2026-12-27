import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { computed, ref, shallowRef, watch, nextTick } from 'vue'

// Test the actual hub watcher code with deterministic viewport geometry and
// animation frames; no duplicate scroll implementation, no live AI calls.
const hub = await readFile(new URL('../components/ai/TimiHub.vue', import.meta.url), 'utf8')
const segment = hub.slice(hub.indexOf('const stickToBottom = ref(true)'), hub.indexOf('const feedMuted = ref(false)'))
const compiled = ts.transpileModule(segment + '\nObject.assign(out,{pinFeedBottom,onFeedScroll,onFeedInteraction})', {
  compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.CommonJS },
}).outputText

function fixture(initial, mobile = true) {
  const messages = ref(initial), status = ref('idle'), regeneratingId = ref(null), regenerationError = ref(null)
  const frames = new Map(), positions = new Map(), out = {}
  let counter = 0, scroll = 0
  const feed = { clientHeight: 400, scrollHeight: 1600,
    get scrollTop() { return scroll },
    set scrollTop(value) { scroll = Math.max(0, Math.min(value, this.scrollHeight - this.clientHeight)) },
    querySelectorAll() { return [...positions].map(([id, top]) => ({ dataset:{timiMessageId:id},offsetParent:feed,offsetTop:top })) },
  }
  runInNewContext(compiled, { out, messages, status, regeneratingId, regenerationError, ref, watch, nextTick,
    activeChatId:ref('chat'), feedEl:shallowRef(feed), composerInset:ref(0), progressLabel:ref(''), voiceActive:ref(false),
    docked:ref(false), isMobile:ref(mobile), trackComposerPosition(){}, finishOrbFlight(){},
    getComputedStyle:()=>({paddingTop:'8px'}),
    requestAnimationFrame:callback=>{frames.set(++counter,callback);return counter}, cancelAnimationFrame:id=>frames.delete(id),
  })
  async function flush() { await nextTick(); const callbacks=[...frames.values()]; frames.clear(); callbacks.forEach(callback=>callback()); await nextTick() }
  return { messages,status,regeneratingId,regenerationError,feed,positions,flush,...out }
}
const user = id => ({id, role:'user',text:'Вопрос'})
const agent = (id, text='Ответ') => ({id, role:'agent',text})

test('completed long reply starts at its first line and remains anchored across composer resize', async () => {
  for (const mobile of [true,false]) {
    const f=fixture([user('u0'),agent('a0')],mobile)
    f.messages.value.push(user('u1')); f.status.value='typing'; await f.flush()
    assert.equal(f.feed.scrollTop,1200)
    f.positions.set('a1',1610); f.feed.scrollHeight=3000
    f.messages.value.push(agent('a1','Очень длинный ответ')); f.status.value='idle'; await f.flush()
    assert.equal(f.feed.scrollTop,1602)
    f.feed.clientHeight=290; f.pinFeedBottom(); await f.flush()
    assert.equal(f.feed.scrollTop,1602,'keyboard resize must not jump to the end')
    f.onFeedInteraction(); f.feed.scrollTop=2150; f.onFeedScroll(); f.pinFeedBottom(); await f.flush()
    assert.equal(f.feed.scrollTop,2150,'a user can continue reading down the answer')
  }
})

test('manual history scrolling during active request does not jump on completion', async () => {
  const f=fixture([user('u0'),agent('a0')]); f.messages.value.push(user('u1')); f.status.value='typing'; await f.flush()
  f.onFeedInteraction(); f.feed.scrollTop=220; f.onFeedScroll()
  f.positions.set('a1',1610); f.feed.scrollHeight=3000
  f.messages.value.push(agent('a1')); f.status.value='idle'; await f.flush()
  assert.equal(f.feed.scrollTop,220)
})

test('regenerating an earlier reply scrolls to the replaced answer, not the latest message', async () => {
  const f=fixture([user('u0'),agent('a0'),user('u1'),agent('a1')]); f.positions.set('a0',220); f.positions.set('a1',1100)
  f.status.value='typing'; f.regeneratingId.value='a0'; await f.flush()
  f.messages.value[1]=agent('a0','Обновлённый ответ'); f.feed.scrollHeight=2200
  f.regeneratingId.value=null; f.status.value='idle'; await f.flush()
  assert.equal(f.feed.scrollTop,212)
  // A cancelled regeneration leaves the previous result and reading position.
  f.onFeedInteraction(); f.feed.scrollTop=500; f.onFeedScroll()
  f.status.value='typing'; f.regeneratingId.value='a0'; await f.flush()
  f.regeneratingId.value=null; f.status.value='idle'; await f.flush()
  assert.equal(f.feed.scrollTop,500)
})

test('short new answer clamps to the reachable bottom and history hydration is not a new answer', async () => {
  const f=fixture([])
  f.positions.set('old',1400); f.messages.value=[user('u0'),agent('old')]; await f.flush()
  assert.equal(f.feed.scrollTop,1200,'existing history retains ordinary bottom placement')
  f.messages.value.push(user('u1')); f.status.value='typing'; await f.flush()
  f.positions.set('short',1650); f.feed.scrollHeight=1810
  f.messages.value.push(agent('short')); f.status.value='idle'; await f.flush()
  assert.equal(f.feed.scrollTop,1410,'short response fits; no blank padding is invented')
})

test('attached result viewport has one scroll root and retains actual reply payloads', async () => {
  const dock=await readFile(new URL('../components/ai/TimiDockStatus.vue',import.meta.url),'utf8')
  assert.match(hub, /<div v-else-if="showDockContent" ref="dockContentEl" class="timi-hub__dock-content">/)
  assert.match(hub, /<TimiDockStatus\s+v-else-if="showDockResult && \(dockResultText \|\| lastDockMessage\?\.widget \|\| lastDockMessage\?\.planWidget \|\| lastDockMessage\?\.infoWidgets\?\.length \|\| lastDockMessage\?\.actions\?\.length \|\| lastDockMessage\?\.liveWidget \|\| lastDockMessage\?\.sources\?\.length\)"\s+:key="lastDockMessage\?\.id"/)
  const outer=hub.match(/\.timi-hub__dock-content \{([^}]+)\}/)?.[1]
  const inner=dock.match(/\.dock-status \{([^}]+)\}/)?.[1]
  assert.ok(outer && inner)
  assert.match(outer, /@include hide-scrollbar;/)
  assert.match(outer, /min-block-size: 0;/)
  assert.match(outer, /overflow-y: auto;/)
  assert.match(inner, /max-block-size: none;\s*overflow: visible;/)
  assert.doesNotMatch(inner, /overflow(?:-y)?: (?:auto|scroll|hidden|clip);/)
})

test('attached result viewport resets on completed replacement but not an update to the same reply', async () => {
  const code=hub.slice(hub.indexOf('const dockContentEl = ref<'),hub.indexOf('const hubRoot = ref<'))
  const output=ts.transpileModule(code+'\nObject.assign(out,{dockContentEl})', {compilerOptions:{target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.CommonJS}}).outputText
  const out={}, lastDockMessage=ref({id:'old',text:'Original'}),showDockProgress=ref(false)
  runInNewContext(output,{out,ref,watch,lastDockMessage,showDockProgress})
  out.dockContentEl.value={scrollTop:300}
  lastDockMessage.value={id:'old',text:'More context'}; await nextTick()
  assert.equal(out.dockContentEl.value.scrollTop,300,'same reply update must not reset reading position')
  lastDockMessage.value={id:'new',text:'Completed'}; await nextTick()
  assert.equal(out.dockContentEl.value.scrollTop,0,'replacement opens at first line')
  out.dockContentEl.value.scrollTop=120; showDockProgress.value=true; await nextTick()
  assert.equal(out.dockContentEl.value.scrollTop,0,'new progress opens at first stage')
  out.dockContentEl.value.scrollTop=120; showDockProgress.value=false; await nextTick()
  assert.equal(out.dockContentEl.value.scrollTop,0,'completed regeneration opens at first line even if id is unchanged')
})


test('a folded mobile response reopens only when its answer object is successfully replaced', async () => {
  const panel = await readFile(new URL('../components/ai/TimiPanel.vue', import.meta.url), 'utf8')
  const segment = panel.slice(panel.indexOf('const foldedReply = '), panel.indexOf('const hasCards = '))
  const out = {}
  const messages = ref([user('u0'), agent('a0', 'Первый ответ')])
  const status = ref('idle')
  runInNewContext(ts.transpileModule(segment+'\nObject.assign(out,{foldedReply,response,collapsed})', {
    compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.CommonJS },
  }).outputText, { out, messages, status, computed, ref, shallowRef })
  const { response, collapsed, foldedReply } = out
  // Execute the current toggle semantics, not an assumed object-vs-id implementation.
  const closeValue = panel.includes('@click="foldedReply = collapsed ? null : response.id"') ? response.value.id : response.value
  foldedReply.value = closeValue
  assert.equal(collapsed.value, true)
  status.value = 'typing'
  assert.equal(response.value, null)
  status.value = 'idle'
  assert.equal(collapsed.value, true, 'failed or cancelled regeneration does not reopen old cards')
  status.value = 'typing'
  messages.value[1] = agent('a0', 'Новый ответ с тем же message ID')
  status.value = 'idle'
  assert.equal(collapsed.value, false, 'successful regeneration reopens the replacement cards')
  assert.match(panel, /@click="foldedReply = collapsed \? null : response"/)
  assert.match(panel, /@close="foldedReply = response"/)
})
