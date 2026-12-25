import test from 'node:test'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {createJiti} from 'jiti'
const jiti=createJiti(import.meta.url,{alias:{'~':fileURLToPath(new URL('../',import.meta.url)),'@':fileURLToPath(new URL('../',import.meta.url))}})
const {packMessageAttachment,unpackMessageAttachment}=await jiti.import('../server/utils/aiMemory.ts')
const infoWidgets=[{kind:'metric',title:'Показатель',items:[{label:'Проверено',number:2,total:5,actions:['remove']}]}]
test('rich history keeps only typed read-only cards and verified Wikimedia direct media, preserving legacy rows',()=>{
  const video={title:'Fixture',url:'https://commons.wikimedia.org/wiki/File:Fixture.webm',videoUrl:'https://upload.wikimedia.org/wikipedia/commons/a/ab/Fixture.webm',imageUrl:'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Fixture.webm/640px-Fixture.jpg'}
  const unsafe={title:'Fake',url:'https://example.test/a',videoUrl:'https://upload.wikimedia.org/wikipedia/commons/a/ab/Fixture.webm'}
  const restored=unpackMessageAttachment(packMessageAttachment(undefined,{query:'видео океана',sources:[video,unsafe],block:'internal'},{infoWidgets,liveWidget:'stats'}))
  assert.deepEqual(restored.sources,[video,{title:'Fake',url:'https://example.test/a'}])
  assert.equal(restored.infoWidgets[0].items[0].actions,undefined);assert.equal(restored.infoWidgets[0].items[0].number,2);assert.equal(restored.liveWidget,'stats')
  const noSearch=unpackMessageAttachment(packMessageAttachment(undefined,undefined,{infoWidgets}))
  assert.equal(noSearch.infoWidgets[0].kind,'metric')
  assert.deepEqual(unpackMessageAttachment({kind:'list',items:[]}),{widget:{kind:'list',items:[]}})
})
