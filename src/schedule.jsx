import React, {useState, useEffect} from 'react'
import {ChevronLeft, ChevronRight, Plus, ArrowRight, Clock, ArchiveRestore, Archive, MapPin} from 'lucide-react'
import {useDashboard, dayLabel, todayString, uid, put, percent} from './model'
import {archiveReport, classesOn, exams, shift, weekday, archived} from './academics'
import {activeTerm,termOptions} from './semester-tools'

const weekdays = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
const short = day=>dayLabel(day,{day:'numeric',month:'short'})
export function useClock() {
  const [now,setNow]=useState(()=>new Date())
  useEffect(()=>{const tick=()=>setNow(new Date());const id=setInterval(tick,30000)
    window.addEventListener('focus',tick)
    return ()=>{clearInterval(id);window.removeEventListener('focus',tick)}
  },[])
  return now
}
export function ClassForm({item,date}) {
  const {data,course,update,close}=useDashboard()
  const [remove,setRemove]=useState(false)
  const day=date||todayString()
  const [draft,set]=useState(()=>item||{id:uid(),courseId:course.id,kind:'Lecture',room:'',start:'09:00',end:'10:00',
    from:day,until:shift(day,111),days:[weekday(day)],skip:[]})
  const field=k=>({value:draft[k],onChange:e=>set({...draft,[k]:e.target.value})})
  function save(rows){update({classes:rows},'Timetable updated');close()}
  const rows=data.classes||[]
  const clash=rows.find(r=>r.id!==draft.id&&r.days.some(n=>draft.days.includes(n))&&r.start<draft.end&&r.end>draft.start&&r.until>=draft.from&&r.from<=draft.until)
  return <form className="stack" onSubmit={e=>{e.preventDefault();save(put(rows,draft))}}>
    <label>Course<select {...field('courseId')}>{data.courses.filter(c=>!archived(data,c)).map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
    <div className="form-grid">
      <label>Class type<select {...field('kind')}>{['Lecture','Tutorial','Lab','Practical','Seminar','Workshop'].map(t=><option key={t}>{t}</option>)}</select></label>
      <label>Room or location<input {...field('room')}/></label>
      <label>Start time<input type="time" required {...field('start')}/></label>
      <label>End time<input type="time" required {...field('end')}/></label>
      <label>First date<input type="date" required {...field('from')}/></label>
      <label>Last date<input type="date" required min={draft.from} {...field('until')}/></label>
    </div>
    <b>Repeat every week</b>
    <div className="alert-options">{weekdays.map((d,i)=><button key={d} type="button" aria-pressed={draft.days.includes(i)}
      onClick={()=>set({...draft,days:draft.days.includes(i)?draft.days.filter(n=>n!==i):[...draft.days,i]})}>{d}</button>)}</div>
    {draft.start>=draft.end && <p className="error">Choose an end time after the start.</p>}
    {clash && <p className="warning">Possible overlap with {data.courses.find(c=>c.id===clash.courseId)?.name} at {clash.start}.</p>}
    {draft.skip.map(d=><button className="text-link" key={d} type="button" onClick={()=>set({...draft,skip:draft.skip.filter(n=>n!==d)})}>Restore {dayLabel(d)}</button>)}
    {item&&date&&<button className="soft" type="button" onClick={()=>save(put(rows,{...item,skip:[...item.skip,date]}))}>Skip only {dayLabel(date)}</button>}
    <div className="form-actions">{item&&<button type="button" className={remove?'danger':'text-link remove'} onClick={()=>remove?save(rows.filter(r=>r.id!==item.id)):setRemove(true)}>{remove?'Confirm delete':'Delete series'}</button>}
      <button className="primary" disabled={!draft.days.length||draft.end<=draft.start}>Save class</button></div>
  </form>
}

export function ClassRow({row,day}) {
  const {data,open}=useDashboard()
  const course=data.courses.find(c=>c.id===row.courseId)
  return <button className={'class-row '+course.color} onClick={()=>open('class',row,{date:day})}>
    <time>{row.start}<small>{row.end}</small></time><span><b>{course.shortName || course.name}</b><small>{row.kind} · {day?short(day):weekdays.filter((_,i)=>row.days.includes(i)).join(', ')+' · '+short(row.from)+' – '+short(row.until)}</small></span>
    <small><MapPin size={14}/>{row.room||'TBA'}</small></button>
}

export function Timetable(){
  const {data,open}=useDashboard()
  const [anchor,set]=useState(todayString)
  const first=shift(anchor,-weekday(anchor))
  const week=weekdays.map((name,i)=>{const date=shift(first,i);return {date,name,rows:classesOn(data,date)}})
  return <div className="stack feature">
    <div className="page-heading"><h1>Weekly timetable</h1><button className="primary" onClick={()=>open('class',null,{date:anchor})}><Plus size={16}/>Add class</button></div>
    <section className="panel">
      <div className="panel-head"><h2>{short(first)} – {dayLabel(shift(first,6))}</h2>
        <div className="actions"><button className="icon" aria-label="Previous week" onClick={()=>set(shift(anchor,-7))}><ChevronLeft/></button>
          <button className="outline" onClick={()=>set(todayString())}>Today</button>
          <button className="icon" aria-label="Next week" onClick={()=>set(shift(anchor,7))}><ChevronRight/></button></div></div>
      <div className="week-grid">{week.map(({name,date,rows})=><div key={date} className={date===todayString()?'current-day':''}>
        <button onClick={()=>open('class',null,{date})} aria-label={'Add class on '+dayLabel(date)}>{name} {Number(date.slice(-2))}<Plus size={13}/></button>
        {rows.map(row=>{const c=data.courses.find(c=>c.id===row.courseId)
          return <button className={'period '+c.color} key={row.id} onClick={()=>open('class',row,{date})}>
            <small>{row.start} – {row.end}</small><b>{c.shortName||c.name}</b><small>{row.kind}<br/> {row.room}</small>
          </button>})}
        {!rows.length&&<small>Free</small>}
      </div>)}</div>
    </section>
    <section className="panel"><div className="panel-head"><h2>Recurring classes</h2><input type="date" aria-label="Jump to date" value={anchor} onChange={e=>e.target.value&&set(e.target.value)}/></div>
      {(data.classes||[]).filter(r=>data.courses.some(c=>c.id===r.courseId&&!archived(data,c))).map(row=><ClassRow key={row.id} row={row}/>)}
      {!data.classes?.length&&<p className="muted">Add a weekly lecture, tutorial or practical. Select a class in the week to skip a single date.</p>}
    </section>
  </div>
}

export function ExamList({compact=false}){
  const {data,open,choose}=useDashboard()
  const now=useClock()
  const list=exams(data,now)
  if(compact&&!list.length)return null
  const pending=data.entries.filter(e=>e.type==='Exam'&&!e.date&&e.score==null&&!e.missed&&data.courses.some(c=>c.id===e.courseId&&(c.term||data.term)===activeTerm(data)))
  return <section className="panel exams">
    <div className="panel-head"><h2>Exam countdown</h2><Clock size={17}/></div>
    {!list.length&&<p className="muted">Add an Exam with a date to prioritise revision.</p>}
    {list.slice(0,compact?2:undefined).map(({entry,course,days,remaining,daily,topics,left,grades,weak})=>
      <div key={entry.id} className="exam-row">
        <button onClick={()=>open('entry',entry)}><span>{course.name}<small>{short(entry.date)} {entry.time} · {entry.title}</small></span>
          <b>{days>0 ? days+'d' : Math.floor(remaining/60)+'h '+remaining%60+'m'}</b></button>
        <p>{left?daily+' topic'+(daily===1?'':'s')+' per day · '+left+' left':topics.length?'Review studied topics':'Practise a past paper'}{grades.examNeeded!=null?' · Aim for '+percent(grades.examNeeded):''}</p>
        <button className="text-link" onClick={()=>choose(course.id,'Practice')}>{topics[0]?(weak.has(topics[0].topic)?'Revisit ':'Start with ')+topics[0].topic:'Open practice'} <ArrowRight size={14}/></button>
      </div>)}
    {!compact && pending.map(e=><button className="text-link" key={e.id} onClick={()=>open('entry',e)}>Set exam date · {data.courses.find(c=>c.id===e.courseId).shortName}</button>)}
  </section>
}

export function ArchivePage(){
  const {data,update,choose,open}=useDashboard()
  const [confirm,set]=useState('')
  const terms=termOptions(data,true)
  const live=termOptions(data)
  const [base,setBase]=useState(terms[0])
  const compare=archiveReport(data,terms.includes(base)?base:terms[0])
  function toggle(term,restore){
    const archivedTerms=restore?data.archivedTerms.filter(t=>t!==term):[...(data.archivedTerms||[]),term]
    const studyTerm=restore?term:live.find(t=>t!==term)
    update({archivedTerms,studyTerm,courses:data.courses.map(c=>({...c,term:c.term||data.term}))},restore?'Semester restored':'Semester archived')
    set('')
  }
  return <div className="stack feature">
    <div className="page-heading"><h1>Semester archive</h1><button className="outline" onClick={()=>open('course')}><Plus size={16}/>Add course</button></div>
    <p className="muted">Compare averages across courses with marks. Archiving hides a term from daily planning and reminders. Restore it to edit courses.</p>
    <label>Compare CA against<select value={compare.term} onChange={e=>setBase(e.target.value)}>{terms.map(t=><option key={t}>{t}</option>)}</select></label>
    {terms.map(term=>{
      const r=archiveReport(data,term), past=!live.includes(term)
      const diff=r.average!==null&&compare.average!==null?r.average-compare.average:null
      return <section className="panel" key={term}>
        <div className="panel-head"><h2>{term}{past&&<small>Archived</small>}</h2>
          <button className="outline" disabled={!past&&live.length<2} onClick={()=>past||confirm===term?toggle(term,past):set(term)}>
            {past?<ArchiveRestore size={16}/>:<Archive size={16}/>}{past?'Restore':confirm===term?'Confirm archive':'Archive'}</button></div>
        <div className="stats-line"><span>Mean CA<b>{percent(r.average)}</b></span>
        <span>CA difference<b>{diff===null||term===compare.term?'—':(diff>0?'+':'')+Number(diff.toFixed(1))+' pts'}</b></span>
        <span>Final mean ({r.graded})<b>{percent(r.final)}</b></span><span>Topics<b>{r.studied}/{r.total}</b></span></div>
        {r.rows.map(({course,grades})=><button key={course.id} className="simple-row" disabled={past} onClick={()=>choose(course.id,'Overview')}>
          <b>{course.name}</b><small>CA {percent(grades.current)} · Final {percent(grades.final)}</small></button>)}
        {!past&&live.length<2&&<p className="hint">Add a course in your next term before archiving this one.</p>}
      </section>
    })}
  </div>
}
