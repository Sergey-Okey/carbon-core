import assert from 'node:assert/strict'
import test from 'node:test'
import {createJiti} from 'jiti'
import {readFileSync} from 'node:fs'
const jiti=createJiti(import.meta.url)
const {normalizeReply}=await jiti.import('../server/utils/aiProtocol.ts')
const {parseCommonsVideos}=await jiti.import('../server/utils/aiSearch.ts')
const {nativeVideoRequested,TIMI_NATIVE_PRESENTATION_PROMPT}=await jiti.import('../server/utils/timiNativePresentation.ts')
test('native prompt requests read-only info content while retaining existing permission gates',()=>{
 assert.match(TIMI_NATIVE_PRESENTATION_PROMPT,/infoWidgets/);assert.match(TIMI_NATIVE_PRESENTATION_PROMPT,/progress/)
 const act=readFileSync(new URL('../server/api/ai/act.post.ts',import.meta.url),'utf8')
 assert.match(act,/body\?\.presentation==='cof-native-v1'/)
 assert.match(act,/nativePresentation&&!wantsNoTimiWidget\(userText\)/)
 assert.equal(nativeVideoRequested('Покажи видео про океан'),true)
 assert.equal(nativeVideoRequested('Не показывай видео'),false)
 const normalized=normalizeReply(JSON.stringify({message:'Answer',actions:[],infoWidgets:[{kind:'progress',title:'Actual',items:[{label:'Done',number:2,total:5,actions:['remove']}]}]}))
 assert.equal(normalized.infoWidgets[0].items[0].number,2)
 assert.equal('actions' in normalized.infoWidgets[0].items[0],false)
 assert.deepEqual(normalized.actions,[])
})
test('video search parser keeps only actual Wikimedia URLs with explicit free license and reasonable size',()=>{
 const fixture={ns:6,title:'File:Fixture.webm',imageinfo:[{mime:'video/webm',size:1200,descriptionurl:'https://commons.wikimedia.org/wiki/File:Fixture.webm',url:'https://upload.wikimedia.org/wikipedia/commons/a/ab/Fixture.webm',thumburl:'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Fixture.webm/640px-Fixture.webm.jpg',extmetadata:{LicenseShortName:{value:'CC BY-SA 4.0'}}}]}
 assert.equal(parseCommonsVideos({query:{pages:[fixture]}}).length,1)
 const bad=structuredClone(fixture);bad.imageinfo[0].extmetadata.LicenseShortName.value='Non-free'
 assert.equal(parseCommonsVideos({query:{pages:[bad]}}).length,0)
 bad.imageinfo[0].extmetadata.LicenseShortName.value='CC BY-SA 4.0';bad.imageinfo[0].url='https://evil.example/fixture.webm'
 assert.equal(parseCommonsVideos({query:{pages:[bad]}}).length,0)
})
