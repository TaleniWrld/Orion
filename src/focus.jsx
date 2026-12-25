import React,{useEffect,useState} from 'react'
import {Play, Pause, Timer, X, ExternalLink, Clock, CalendarDays} from 'lucide-react'
import {useDashboard, todayString, dayLabel} from './model'
import {buildPlan,toggleSession} from './study-plan'
import {semesterReport} from './semester-tools'
import {classesOn} from './academics'
import {useClock} from './schedule'

const key='studyhall:focus'
export function useFocus(disabled){
  const [timer,setTimer]=useState(()=>{
    if(!disabled)try{
      const saved=JSON.parse(localStorage.getItem(key))
      if(saved?.session?.id && typeof saved.session.title==='string'&&Number.isFinite(saved.left))return saved
    }catch{ /* Start without a saved timer */ }
    return null
  })
  function set(value) {
    setTimer(value)
    if(!disabled)try{if(value)localStorage.setItem(key,JSON.stringify(value));else localStorage.removeItem(key)}catch{ /* Session only */ }
  }
  return {timer,set}
}

export function TimerForm({session}){
  const {focus,close}=useDashboard()
  const [work,setWork]=useState(Math.min(25,session.minutes))
  const [rest,setRest]=useState(5)
  return <form className="stack" onSubmit={e=>{e.preventDefault()
    focus.set({session,work:+work,rest:+rest,phase:'Focus',left:+work*60000,until:Date.now()+work*60000})
    close()
  }}>
    <b>{session.title}</b>
    <div className="form-grid">
      <label>Focus minutes<input type="number" required min="1" max="180" value={work} onChange={e=>setWork(e.target.value)}/></label>
      <label>Break minutes<input type="number" required min="1" max="60" value={rest} onChange={e=>setRest(e.target.value)}/></label>
    </div>
    <p className="hint">The timer follows you across pages. After focusing, choose whether to complete the lesson or continue after a break.</p>
    {focus.timer&&<p className="warning">Starting a new timer replaces your current one.</p>}
    <button className="primary">{focus.timer?'Replace timer':'Start focus'}</button>
  </form>
}

export function FocusBar(){
  const {focus:{timer:t,set},data,update}=useDashboard()
  const [now,clock]=useState(Date.now)
  useEffect(()=>{
    if(!t?.until)return
    clock(Date.now())
    const tick=setInterval(()=>clock(Date.now()),500)
    return ()=>clearInterval(tick)
  },[t])
  if(!t)return null
  const left=t.until?Math.max(0,Math.min(t.left,t.until-now)):t.left
  const secs=Math.ceil(left/1000)
  const isWork=t.phase==='Focus'
  const valid=data.courses.some(c=>c.id===t.session.courseId)&&!data.studyHistory?.some(s=>s.id===t.session.id)
  function next(finish){
    if(finish&&valid)update(toggleSession(data,t.session),'Session complete')
    const n=(isWork?t.rest:t.work)*60000
    set({...t,phase:isWork?'Break':'Focus',until:Date.now()+n,left:n,finished:t.finished||finish})
  }
  return <div className="focus-bar"><Timer size={20}/><div><b>{t.session.title}</b>
    <small>{t.phase} · {t.until?'Running': 'Paused'}</small></div>
    <strong>{String(Math.floor(secs/60)).padStart(2,'0')}:{String(secs%60).padStart(2,'0')}</strong>
    {!!secs&&<button className="icon" aria-label={t.until?'Pause timer':'Resume timer'} onClick={()=>set({...t,left,until:t.until?0:Date.now()+left})}>{t.until?<Pause/>:<Play/>}</button>}
    {!secs&&<b role="status">{t.phase} complete</b>}
    {isWork&&valid&&<button className="soft" onClick={()=>next(true)}>Finish lesson</button>}
    {!t.finished&&<button className="text-link" onClick={()=>next(false)}>{isWork?'Take break':'Resume focus'}</button>}
    <button className="icon" aria-label="Stop timer" onClick={()=>set(null)}><X/></button>
  </div>
}

export function Widgets({standalone=false}){
  const {data,demo,open,notify}=useDashboard()
  const now=useClock()
  const report=semesterReport(data,now)
  const classes=classesOn(data,todayString(now))
  const today=buildPlan(data,now).days[0]
  const pending=today.sessions.filter(s=>!s.done)
  function popup(){
    if(window.webkit?.messageHandlers?.widgets)window.webkit.messageHandlers.widgets.postMessage('show')
    else if(!window.open('?widgets','OrionWidgets','popup,width=395,height=640'))notify('Allow pop-ups to pin widgets')
  }
  return <section className="panel widgets">
    <div className="panel-head"><h2>{standalone?'Orion':'Today'} <small>{dayLabel(today.date,{weekday:'short',day:'numeric',month:'short'})}</small></h2>
      {!standalone&&!demo&&<button className="text-link" onClick={popup}>Pop out <ExternalLink size={14}/></button>}</div>
    <h3>Today’s study plan</h3>
    {!pending.length&&<p className="hint">{today.completed?'All sessions complete.':'No sessions planned today.'}</p>}
    {pending.map(s=><button disabled={standalone} className="simple-row" key={s.id} onClick={()=>open('timer',s)}><Clock size={15}/><span>{s.title}</span><small>{s.minutes} min</small></button>)}
    {!!classes.length&&<h3>Classes</h3>}
    {classes.map(r=><div className="simple-row" key={r.id}><b>{r.start}</b>{data.courses.find(c=>c.id===r.courseId).shortName} · {r.kind}<small>{r.room}</small></div>)}
    <h3>Next deadlines</h3>
    {!report.upcoming.length&&<p className="hint">No upcoming deadlines.</p>}
    {report.upcoming.slice(0,4).map(e=><button disabled={standalone} key={e.id} className="simple-row" onClick={()=>open('entry',e)}><CalendarDays size={15}/><span>{e.title}<small>{data.courses.find(c=>c.id===e.courseId).shortName}</small></span><small>{dayLabel(e.date,{day:'numeric',month:'short'})} {e.time}</small></button>)}
  </section>
}
