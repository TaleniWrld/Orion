import { progress } from './semester-tools.js'

const canonical = text=>text.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
export function proposeLinks(entries,original){
  const used=new Set()
  const links={}
  for (const e of entries){
    const free=original.filter(o=>o.type===e.type&&!used.has(o.id))
    let matches=free.filter(o=>canonical(o.title)===canonical(e.title))
    const num=e.title.match(/\d+$/)?.[0]
    if(!matches.length&&num)matches=free.filter(o=>o.title.match(/\d+$/)?.[0]===num)
    if(!matches.length&&e.type==='Exam')matches=free
    if(matches.length===1){links[e.id]=matches[0].id;used.add(matches[0].id)}
  }
  return links
}

// Revisions are additive. Missing rows can represent private coursework or a
// failed extraction. Keep them and require explicit edits for removals.
export function revise(data,id,incoming,links,applyRules=false){
  const previous=data.courses.find(c=>c.id===id)
  if(!previous)throw Error('Choose an existing course.')
  const changes=[]
  const next={...previous}
  if(id==='calc')next.example=false
  if(applyRules){
    for(const field of ['rule','threshold','examMin','caWeight']){
      const value=incoming.course[field]
      if(value!==null&&value!==previous[field]){
        changes.push(({rule:'CA calculation',threshold:'Minimum CA',examMin:'Minimum exam',caWeight:'CA share'})[field]+' · '+previous[field]+' → '+value)
        next[field]=value
      }
    }
  }
  next.chapters=[...previous.chapters]
  const chapterIds=new Map()
  for(const fresh of incoming.course.chapters){
    const index=next.chapters.findIndex(ch=>canonical(ch.title)===canonical(fresh.title))
    if(index<0){
      next.chapters.push(fresh)
      chapterIds.set(fresh.id,fresh.id)
      changes.push('Add chapter · '+fresh.title)
    }else{
      const old=next.chapters[index]
      chapterIds.set(fresh.id,old.id)
      const added=fresh.topics.filter(t=>t.trim()&&!old.topics.some(x=>canonical(t)===canonical(x)))
      if(added.length){
        changes.push(old.title+' · Add '+added.join(', '))
        next.chapters[index]={...old,topics:[...old.topics,...new Set(added)],studied:progress(old).studied,done:false}
      }
    }
  }
  const entries=[...data.entries]
  const used=new Set()
  for(const fresh of incoming.entries){
    const match=links[fresh.id]
    if(match==='skip')continue
    const coverage=(fresh.chapterIds||[]).map(k=>chapterIds.get(k)).filter(Boolean)
    if(!match){
      changes.push('Add assessment · '+fresh.title+' · '+(fresh.date||'Date pending')+' · '+fresh.weight+'% CA')
      entries.push({...fresh,courseId:id,score:null,missed:false,chapterIds:coverage})
      continue
    }
    const index=entries.findIndex(e=>e.courseId===id&&e.id===match)
    if(index<0||entries[index].type!==fresh.type||used.has(match))throw Error('Match each existing assessment only once.')
    used.add(match)
    const old=entries[index], merged={...old}
    for(const key of ['title','date','time','endTime','venue','weight']){
      if(key==='weight' && (!applyRules||next.rule!=='weighted'))continue
      if((fresh[key]||key==='weight')&&fresh[key]!==old[key]){
        changes.push(old.title+' · '+key+' · '+(old[key]??'')+' → '+fresh[key])
        merged[key]=fresh[key]
      }
    }
    if(coverage.length&&JSON.stringify(coverage)!==JSON.stringify(old.chapterIds)){
      merged.chapterIds=coverage
      changes.push(old.title+' · Update chapter coverage')
    }
    entries[index]=merged
  }
  const contacts=[...data.contacts]
  for(const person of incoming.contacts){
    const index=contacts.findIndex(c=>c.courseId===id&&canonical(c.name)===canonical(person.name))
    if(index<0){contacts.push({...person,courseId:id});changes.push('Add lecturer · '+person.name)}
    else{
      const c={...contacts[index]}
      for(const k of ['role','email','phone','hours','office','lectures']){
        if(person[k]&&person[k]!==c[k]){changes.push(c.name+' · '+k+' · '+c[k]+' → '+person[k]);c[k]=person[k]}
      }
      contacts[index]=c
    }
  }
  const retained=data.entries.filter(e=>e.courseId===id&&!used.has(e.id)).map(e=>e.title)
  return {changes,retained,patch:{activeId:id,studyTerm:previous.term||data.term,courses:data.courses.map(c=>c.id===id?next:c),entries,contacts}}
}
