import assert from 'node:assert/strict'
import test from 'node:test'
import {createJiti} from 'jiti'
const jiti=createJiti(import.meta.url)
const {voiceWorkspaceKinds,voiceNeedsConfirmation}=await jiti.import('../server/utils/timiVoiceActions.ts')
test('native voice requires explicit, typed workspace object and current instruction',()=>{
  for (const [command,kind] of [
    ['Тими, создай мне новую доску Работа','createBoard'],
    ['Переименуй доску Работа в Проект','updateBoard'],
    ['Создай этап Спрос с задачами','createMilestone'],
    ['Добавь задачу в этап Продажи','addStageTasks'],
    ['Разбей этап Продажи на задачи','addStageTasks'],
    ['Перенеси этот план на активную доску','createBoardPlan'],
    ['Составь план запуска на текущей доске','createBoardPlan'],
    ['Создай задачу купить молоко','createTask'],
    ['Создай привычку зарядка ежедневно','createHabit'],
    ['Отметь задачу отчёт','completeTask'],
    ['Удали задачу отчёт','deleteTask'],
    ['Архивируй все задачи','archiveTask'],
    ['Напомни завтра в 10 позвонить','createReminder'],
  ]) assert.ok(voiceWorkspaceKinds(command).includes(kind),command)
  for(const command of ['Как создать доску?','Я хочу открыть бизнес','Не создай доску','Создай доску, например для примера','Измени настройки доски','Подтверждаю действие','Удали доску Работа','Расскажи о задаче','Составь план только в чате','Создай задачу?','Создай новую доску','Создай задачу','Создай этап','Напомни мне как зовут сову','Отметь задачу не выполненной','Создай задачу отчёт но не отмечай её']) assert.deepEqual(voiceWorkspaceKinds(command),[],command)
  assert.equal(voiceNeedsConfirmation([{kind:'deleteTask',payload:{id:'t'}}]),true)
  assert.equal(voiceNeedsConfirmation([{kind:'archiveTask',payload:{id:'t'}}]),true)
  assert.equal(voiceNeedsConfirmation([{kind:'createTask',payload:{title:'Тест'}}]),false)
})
