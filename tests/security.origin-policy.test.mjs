import assert from 'node:assert/strict'
import test from 'node:test'
import { allowedWebOrigins, permitsWebWrite } from '../server/utils/webOriginPolicy.ts'
const base={ownOrigin:'https://cof.example.test',allowed:allowedWebOrigins('https://approved.example.test','https://cof.example.test',true),hasCookie:true,hasBearer:false}

test('production CORS never automatically trusts local origins and explicitly configured origins still work',()=>{
  assert.equal(base.allowed.has('http://localhost:8081'),false)
  assert.equal(base.allowed.has('https://approved.example.test'),true)
  assert.equal(allowedWebOrigins('','',false).has('http://localhost:8081'),true)
  assert.equal(allowedWebOrigins('file://bad.test,https://name:secret@bad.test,null','',true).size,0)
})

test('origin guard rejects opaque and cross-origin cookie writes and accepts trusted origin or referer',()=>{
  for(const origin of ['null','file://bad.test','https://evil.example.test','http://cof.example.test']) {
    assert.equal(permitsWebWrite({...base,origin}),false,origin)
  }
  assert.equal(permitsWebWrite({...base,origin:'https://cof.example.test'}),true)
  assert.equal(permitsWebWrite({...base,referer:'https://cof.example.test/app'}),true)
  assert.equal(permitsWebWrite({...base,origin:'null',referer:'https://cof.example.test/app'}),false)
  assert.equal(permitsWebWrite(base),false)
  assert.equal(permitsWebWrite({...base,hasCookie:false}),true,'server callbacks or native requests without cookies')
  assert.equal(permitsWebWrite({...base,hasBearer:true}),true,'native bearer auth is explicit')
})
