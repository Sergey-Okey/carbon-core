// Protocol shared by the read-only native information cards and server validator.
export const TIMI_INFO_KINDS=['metric','progress','comparison','ranking','timeline','schedule','weather','budget','checklist','recipe','nutrition','facts','definition','pros-cons','places','quote','summary','conversion','countdown','chart'] as const
export type TimiInfoKind=typeof TIMI_INFO_KINDS[number]
export type TimiInfoItem={label:string;value?:string;detail?:string;icon?:string;number?:number;total?:number;unit?:string}
export type TimiInfoWidget={kind:TimiInfoKind;title:string;subtitle?:string;items:TimiInfoItem[]}
const kinds=new Set<string>(TIMI_INFO_KINDS)
const icons=new Set(['sparkles','target','flame','clock','check','chart','wallet','heart','star','list','calendar','zap','trophy','rocket','leaf','search','book','users','briefcase','map','settings','layers','shield','arrow-right','pause','help','brain','sun','cloud','rain','snow','thermometer','timer','location','food','calculator','info','image','video'])
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
function text(v:unknown,max:number){return typeof v==='string'?v.replace(/[\u0000-\u001f\u007f<>]/g,' ').replace(/\s+/gu,' ').trim().slice(0,max):''}
function finite(v:unknown){return typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e12?v:undefined}
export function normalizeTimiInfoWidgets(value:unknown):TimiInfoWidget[]{
 if(!Array.isArray(value))return []
 const result:TimiInfoWidget[]=[]
 for(const raw of value.slice(0,6)){
  if(!record(raw)||typeof raw.kind!=='string'||!kinds.has(raw.kind)||!Array.isArray(raw.items))continue
  const title=text(raw.title,64);if(!title)continue
  const items:TimiInfoItem[]=[]
  for(const entry of raw.items.slice(0,8)){
   if(!record(entry))continue
   const label=text(entry.label,72),value=text(entry.value,72),detail=text(entry.detail,160),unit=text(entry.unit,16)
   if(!label)continue
   const number=finite(entry.number),total=finite(entry.total)
   const icon=typeof entry.icon==='string'&&icons.has(entry.icon)?entry.icon:undefined
   items.push({label,...(value?{value}:{}),...(detail?{detail}:{}),...(icon?{icon}:{}),...(number!==undefined?{number}:{}),...(total!==undefined&&total>0&&number!==undefined&&number>=0&&number<=total?{total}:{}),...(unit?{unit}:{})})
   if(items.length>=6)break
  }
  if(!items.length)continue
  const subtitle=text(raw.subtitle,100)
  result.push({kind:raw.kind as TimiInfoKind,title,...(subtitle?{subtitle}:{}),items})
  if(result.length>=3)break
 }
 return result
}
export function infoRatio(item:TimiInfoItem){return item.number!==undefined&&item.total!==undefined&&item.total>0&&item.number>=0&&item.number<=item.total?item.number/item.total:null}
export function infoComparable(items:readonly TimiInfoItem[]){
 if(items.length<2||items.some(i=>i.number===undefined||i.number<0||i.unit!==items[0].unit))return null
 const max=Math.max(...items.map(i=>i.number!));return max>0?items.map(i=>i.number!/max):null
}
const barKinds=new Set<TimiInfoKind>(['comparison','ranking','chart','budget'])
export function infoBarRatios(widget:TimiInfoWidget){
 return barKinds.has(widget.kind)?infoComparable(widget.items):null
}
/** Display the same numeric data used by the chart, not conflicting model prose.
 * These are supplied values, not independently verified measurements. */
export function infoDisplayValue(widget:TimiInfoWidget,index:number):string{
 const item=widget.items[index]
 if(!item)return ''
 const unit=item.unit?' '+item.unit:''
 const numeric=item.number===undefined?'':String(item.number)+unit
 if(widget.kind==='progress'&&infoRatio(item)!==null)return String(item.number)+' из '+String(item.total)+unit
 if(infoBarRatios(widget)!==null)return numeric
 return item.value??numeric
}
export function legacyInfoWidget(widget:{kind:string;title?:string;items:readonly {label:string;value?:string;hint?:string;icon?:string;actions?:unknown[]}[]}):TimiInfoWidget|null{
 if(widget.items.some(i=>i.actions?.length))return null
 const original=widget.title??'',title=original.toLowerCase()
 let kind:TimiInfoKind=widget.kind==='stats'?'metric':widget.kind==='cards'?'facts':'summary'
 if(/погод|weather|прогноз/iu.test(title))kind='weather'
 else if(/бюджет|расход|финанс|budget/iu.test(title))kind='budget'
 else if(/сравнен|comparison/iu.test(title))kind='comparison'
 else if(/расписан|календар|schedule/iu.test(title))kind='schedule'
 else if(/прогресс|progress/iu.test(title))kind='progress'
 else if(/рецепт|recipe/iu.test(title))kind='recipe'
 const items=widget.items.map(i=>({label:i.label,value:i.value,detail:i.hint,icon:i.icon}))
 // No fabricated quantities: older model responses only provide strings.
 return normalizeTimiInfoWidgets([{kind,title:original||'Краткая информация',items}])[0]??null
}
