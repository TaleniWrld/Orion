import React,{useState} from 'react'
import {useDashboard,uid} from './model'

const defaults={goal:50,threshold:40,examMin:0,caWeight:50,rule:'weighted'}
const presets=[
  {...defaults,school:'UNAM',label:'S3512MC Calculus II · 2026',rule:'calculus',id:'calc'},
  {...defaults,school:'UNAM',label:'33BEGS · CA and exam · 2024',id:'science'},
  {...defaults,school:'UNAM',label:'33BEGS · CA only · 2024',caWeight:100,threshold:50,id:'ca'}
]
export function Templates({item,change}){
  const {data,update}=useDashboard()
  const [school,setSchool]=useState(data.school)
  const [label,setLabel]=useState(item.code||item.name||'')
  const [chosen,select]=useState('')
  const custom=data.templates||[]
  const all=[...presets,...custom]
  function apply(id){
    select(id)
    if(!id)return
    const {threshold,examMin,caWeight,goal,rule}=all.find(t=>t.id===id)
    change({...item,threshold,examMin,caWeight,goal,rule})
  }
  function save(){
    const {threshold,goal,examMin,caWeight,rule}=item
    const record={id:uid(),school:school.trim(),label:label.trim(),rule,threshold:+threshold,goal:+goal,examMin:+examMin,caWeight:caWeight===''||caWeight==null?null:+caWeight}
    update({templates:[...custom,record]},'Template saved')
    select(record.id)
  }
  return <details className="template-box">
    <summary>University grading templates</summary>
    <div className="stack">
      <label>Apply grading template<select aria-label="Apply grading template" value={chosen} onChange={e=>apply(e.target.value)}>
        <option value="">Choose a template</option>
        {all.map(t=><option key={t.id} value={t.id}>{t.school} · {t.label}</option>)}</select></label>
      <p className="hint">Confirm your module’s current rules. Templates set the formula and thresholds. Enter individual weights separately. The 33BEGS examples follow the <a target="_blank" rel="noreferrer" href="https://www.unam.edu.na/wp-content/uploads/2023/12/2024-Prospectus-School-of-Science.pdf#page=67">2024 Science prospectus, p. 67</a>.</p>
      <div className="form-grid"><label>University<input value={school} onChange={e=>setSchool(e.target.value)}/></label>
        <label>Template name<input value={label} onChange={e=>setLabel(e.target.value)}/></label></div>
      <button type="button" className="soft" disabled={!label.trim()||!school.trim()||[item.threshold,item.goal,item.examMin,item.caWeight].some(n=>+n<0||+n>100)} onClick={save}>Save current rules as template</button>
      {custom.some(t=>t.id===chosen)&&<button type="button" className="text-link remove" onClick={()=>{update({templates:custom.filter(t=>t.id!==chosen)});select('')}}>Delete saved template</button>}
    </div>
  </details>
}
