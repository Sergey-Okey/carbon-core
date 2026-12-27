import { createHash } from 'node:crypto'
import { timiSyncFingerprintInput, timiSyncStateKeys } from '../../shared/timiSyncFingerprint'
import { expect, test, type Page, type Locator } from '@playwright/test'

async function mockAccount(page:Page,paid:boolean,fresh:boolean){
  const id=`course-${paid?'paid':'free'}-${fresh?'fresh':'old'}`
  const createdAt=new Date(Date.now()-(fresh?60_000:90*86400_000)).toISOString()
  const mutations:{path:string;body:string}[]=[]
  let workspace:Record<string,unknown>={tasks:{tasks:[],completionLog:[]},branches:{boards:[],branches:[]},ui:{activeNav:'board'}}
  const fingerprint=(state:Record<string,unknown>)=>createHash('sha256').update(timiSyncFingerprintInput(state)).digest('hex')
  await page.addInitScript(({id,fresh})=>{
    localStorage.setItem('carbon-onboarding',JSON.stringify({hasSeenOnboarding:true}))
    localStorage.setItem('cof-analytics-consent','denied')
    if(!fresh)localStorage.setItem(`cof-first-task:${id}`,'1')
  },{id,fresh})
  await page.route('**/api/**',route=>{
    const request=route.request(),path=new URL(request.url()).pathname
    if(!['GET','HEAD','OPTIONS'].includes(request.method()))mutations.push({path,body:request.postData()||''})
    if(path==='/api/auth/session')return route.fulfill({json:{user:{id,name:'Участник теста',email:'course@example.test',avatar:'',bio:'',createdAt,provider:'local'},subscription:{active:true,expiresAt:paid?'2099-01-01T00:00:00Z':''}}})
    if(path==='/api/subscription/status')return route.fulfill({json:{active:paid,expiresAt:paid?'2099-01-01T00:00:00Z':'',permanent:paid,checkoutAvailable:false}})
    if(path==='/api/sync'){
      if(request.method()==='POST'){
        const data=request.postDataJSON() as Record<string,unknown>
        if(data.baseFingerprint!==fingerprint(workspace))return route.fulfill({status:409,json:{data:{reason:'sync-conflict'}}})
        workspace=Object.fromEntries(timiSyncStateKeys.filter(key=>data[key]!==undefined).map(key=>[key,data[key]]))
        return route.fulfill({json:{persisted:true,baseFingerprint:fingerprint(workspace)}})
      }
      return route.fulfill({json:{state:workspace,baseFingerprint:fingerprint(workspace)}})
    }
    return route.fulfill({json:{friends:[],boards:[],invitations:[],notifications:[],reminders:[],items:[],messages:[],chats:[],persisted:false}})
  })
  return {id,mutations}
}
async function openSettingsCourse(page:Page){
  await page.locator('[data-tour="header-profile"]').click()
  await page.locator('[data-tour="profile-settings"]').click()
  await page.getByRole('button',{name:'Поведение',exact:true}).click()
  await page.getByTestId('platform-course-entry').click()
}
async function assertAnchor(page:Page,target:Locator){
  await expect(target).toBeVisible()
  const spot=page.getByTestId('course-spot'), card=page.getByTestId('course-card')
  await expect(spot).toBeVisible()
  await expect.poll(async()=>{
    const [a,b,c]=await Promise.all([target.boundingBox(),spot.boundingBox(),card.boundingBox()])
    if(!a||!b||!c)return false
    const anchored=Math.abs(a.x-b.x)<=7&&Math.abs(a.y-b.y)<=7
    const noOverlap=c.x+c.width<=a.x+1||c.x>=a.x+a.width-1||c.y+c.height<=a.y+1||c.y>=a.y+a.height-1
    return anchored&&noOverlap
  }).toBe(true)
  await expect(page.locator('.platform-coach__scrim').first()).toHaveCSS('backdrop-filter','blur(3px)')
}
for(const paid of [false,true])test(`fresh ${paid?'paid':'free'} account can follow real spotlight controls and finish without content mutations`,async({page},info)=>{
  test.setTimeout(180_000)
  const {id,mutations}=await mockAccount(page,paid,true)
  const mobile=info.project.name==='mobile'
  await page.goto('/app')
  const course=page.getByTestId('platform-course'),card=course.getByTestId('course-card')
  await expect(card).toBeVisible({timeout:60_000})
  await assertAnchor(page,page.locator('[data-tour="nav-board"]'))
  await expect(page.getByRole('dialog',{name:'Добро пожаловать в COF'})).toHaveCount(0)
  if(!paid)await page.screenshot({path:info.outputPath('course-anchored-welcome.png'),animations:'disabled'})
  await card.getByRole('button',{name:'Начать',exact:true}).click()
  const actual=async(selector:string,title:string)=>{
    const target=page.locator(selector).first()
    await expect(card.locator('.platform-coach__heading h2')).toHaveText(title)
    await assertAnchor(page,target)
    await target.click()
  }
  const read=async(title:string)=>{
    await expect(card.locator('.platform-coach__heading h2')).toHaveText(title)
    await card.getByRole('button',{name:'Далее',exact:true}).click()
  }
  if(mobile){
    await read('Карта целей')
  }else{
    await actual('[data-tour="nav-board"]','Доска')
    await expect(card.locator('.platform-coach__heading h2')).toHaveText('Ветка')
    await assertAnchor(page,page.locator('[data-tour="board-add-branch"]'))
    if(!paid)await page.screenshot({path:info.outputPath('course-real-board-button.png'),animations:'disabled'})
    await actual('[data-tour="board-add-branch"]','Ветка')
    await expect(card.locator('.platform-coach__heading h2')).toHaveText('Название ветки')
    await page.locator('#branch-name').fill('COURSE_ONLY_BRANCH')
    await page.locator('#branch-name').press('Enter')
    await expect(page.locator('#branch-name')).toBeVisible()
    await read('Название ветки')
    await actual('[data-tour="course-branch-cancel"]','Вернуться на доску')
    await read('Этап')
  }
  await actual('[data-tour="nav-tasks"]','Задачи')
  await actual('[data-tour="task-add-day"]','Новая задача')
  await expect(card.locator('.platform-coach__heading h2')).toHaveText('Название задачи')
  await page.locator('#task-title').fill('COURSE_ONLY_TASK')
  await read('Название задачи')
  await actual('[data-tour="course-task-cancel"]','Закройте пример')
  await actual('[data-tour="habit-add"]','Привычки')
  await actual('[data-tour="course-task-cancel"]','Ежедневная привычка')
  await actual('[data-tour="nav-calendar"]','Календарь')
  await actual('[data-tour="course-calendar-next"]','Следующий период')
  await expect(card.locator('.platform-coach__heading h2')).toHaveText('Аналитика')
  await card.getByRole('button',{name:'Приостановить обучение'}).click()
  await expect(course).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.launch-screen')).toHaveCount(0,{timeout:60_000})
  await openSettingsCourse(page)
  await expect(card.locator('.platform-coach__heading h2')).toHaveText('Аналитика')
  await actual('[data-tour="nav-analytics"]','Аналитика')
  await actual('[aria-label="Период аналитики"] [role="radio"]:last-child','Период')
  if(mobile)await actual('[data-tour="nav-board"]','Тими')
  else {
    await actual('[data-tour="nav-board"]','Тими')
    await actual('[data-tour="header-profile"]','Меню Тими')
    await actual('[data-tour="header-timi"]','Помощник Тими')
  }
  await read('Спросите Тими')
  await actual('[data-tour="nav-friends"]','Общий доступ')
  await read('Совместные доски')
  await actual('[data-tour="header-notifications"]','Уведомления')
  await actual('[data-tour="notification-close"]','Закройте уведомления')
  await actual('[data-tour="header-profile"]','Профиль')
  await read('Ваш профиль')
  await actual('[data-tour="profile-settings"]','Настройки')
  await expect(card.getByText('Вы освоили основы')).toBeVisible()
  const progress=await page.evaluate(id=>JSON.parse(localStorage.getItem('cof-platform-course:v2:'+id)||'null'),id)
  expect(progress.status).toBe('finished')
  expect(progress.completed.length).toBeGreaterThan(mobile?12:19)
  expect(progress.skipped).toHaveLength(0)
  expect(mutations.every(row=>!row.body.includes('COURSE_ONLY_')&&!/\/api\/(ai\/act|ai\/voice|subscription\/checkout|boards\/join|boards\/.*invite)/.test(row.path))).toBe(true)
  await card.getByRole('button',{name:'Завершить',exact:true}).click()
  await expect(course).toHaveCount(0)
})
test('old account is not forced into the course, but can open and skip from Settings',async({page})=>{
  await mockAccount(page,false,false);await page.goto('/app');await expect(page.locator('.launch-screen')).toHaveCount(0,{timeout:60_000})
  await expect(page.getByTestId('platform-course')).toHaveCount(0)
  await openSettingsCourse(page);await page.getByTestId('course-card').getByRole('button',{name:'Пропустить',exact:true}).click()
  await expect(page.getByTestId('platform-course')).toHaveCount(0)
})
