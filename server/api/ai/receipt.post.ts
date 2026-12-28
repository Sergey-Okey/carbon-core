import { requireOptionalAccountBinding } from '../../utils/accountMutationBinding'
import { createError, defineEventHandler, setResponseHeader, getHeader } from 'h3'
import { readOAuthSession } from '../../utils/oauth'
import { enforceRateLimit } from '../../utils/rateLimit'
import { readTimiReceipt, type TimiReceipt } from '../../utils/timiActionReceipt'
import { issueTimiSpeech } from '../../utils/timiSpeech'

function receiptSpeechMessage(result:TimiReceipt):string {
  const count = 'Сервер подтвердил сохранённое состояние для '+result.verifiedCount+' из '+result.total+' действий.'
  if(result.status==='verified')return count
  if(result.status==='expired')return 'Срок проверки истёк. '+count+' Полное сохранение не подтверждено.'
  if(result.status==='unverifiable')return count+' Остальные действия не удалось проверить.'
  return count+' Остальные действия пока не подтверждены.'
}

export default defineEventHandler(async event=>{
  setResponseHeader(event,'Cache-Control','no-store')
  const session=readOAuthSession(event)
  requireOptionalAccountBinding(event, session?.id)
  if(!session)throw createError({statusCode:401,message:'Authentication required'})
  enforceRateLimit(event,'timi-receipt:'+session.id,40,60_000)
  const limit=1024
  if(Number(getHeader(event,'content-length')??0)>limit)throw createError({statusCode:413,message:'Request too large'})
  const chunks:Buffer[]=[]
  let size=0
  for await(const part of event.node.req.iterator({destroyOnReturn:false})){
    const chunk=Buffer.isBuffer(part)?part:Buffer.from(part)
    size+=chunk.length
    if(size>limit){event.node.req.resume();throw createError({statusCode:413,message:'Request too large'})}
    chunks.push(chunk)
  }
  let body:unknown
  try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw createError({statusCode:400,message:'Invalid request'})}
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>key!=='requestId'&&key!=='speak')||('speak' in body&&typeof body.speak!=='boolean')||!('requestId' in body)||typeof body.requestId!=='string'||!(/^[a-zA-Z0-9_-]{1,128}$/).test(body.requestId))throw createError({statusCode:400,message:'Invalid receipt request'})
  let result
  try{result=await readTimiReceipt(session.id,body.requestId)}
  catch{throw createError({statusCode:503,message:'Receipt is temporarily unavailable'})}
  if(!result)throw createError({statusCode:404,message:'Receipt not found'})
  return { ...result, ...('speak' in body && body.speak===true ? { speech:issueTimiSpeech(session.id,receiptSpeechMessage(result),null) } : {}) }
})
