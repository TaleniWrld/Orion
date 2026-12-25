// A module can exist before enrolment and after its course is removed.
// Award credits only when the student confirms a pass or transfer.
export const emptyDegree = {target:0,modules:[],requirements:[]}

export function degreeDemo(courses) {
  const linked = ['old','math','stat','code'].map(id=>{
    const course = courses.find(c=>c.id===id)
    return {id,title:course.name,code:course.code,courseId:id,kind:'core',credits:15,
      completed:id==='old',requires:id==='math'||id==='stat'?['old']:[]}
  })
  return {target:90,modules:[...linked,
    {id:'ml',courseId:'',title:'Machine Learning',code:'DS 301',kind:'core',credits:15,completed:false,requires:['stat','code']},
    {id:'vis',courseId:'',title:'Data Visualisation',code:'DS 310',kind:'elective',credits:15,completed:false,requires:['code']}],
    requirements:[{id:'practical',title:'Complete industry placement',done:false}]}
}

const text = value => typeof value==='string' && value.trim().length>0
const credit = value => Number.isFinite(value) && value>=0 && value<=1e6 && Number(value.toFixed(2))===value
const isRecord = entry => entry && typeof entry==='object' && text(entry.id) && text(entry.title)

export function validateDegree({degree,courses}) {
  if (degree===undefined) return
  if (!degree || !credit(degree.target) || !Array.isArray(degree.modules) || !Array.isArray(degree.requirements))
    throw new Error('Check the degree plan and credit target.')
  const {modules,requirements}=degree
  if (requirements.some(item=>!isRecord(item)||typeof item.done!=='boolean') ||
      new Set(requirements.map(r=>r.id)).size!==requirements.length)
    throw new Error('Check the graduation requirements.')
  const linked = new Set()
  const codes = new Set()
  const courseIds = new Set(courses.map(c=>c.id))
  const byId = new Map()
  for(const m of modules){
    if (!isRecord(m) || typeof m.code!=='string' || typeof m.courseId!=='string' || !credit(m.credits) ||
        typeof m.completed!=='boolean' || !['core','elective'].includes(m.kind) || !Array.isArray(m.requires) ||
        new Set(m.requires).size!==m.requires.length || byId.has(m.id))
      throw new Error('Check your module details. Credits can have up to two decimal places.')
    if (m.courseId && (!courseIds.has(m.courseId) || linked.has(m.courseId)))
      throw new Error('Choose an existing course that is not linked to another module.')
    const code=m.code.replace(/\s/g,'').toUpperCase()
    if (code && codes.has(code)) throw new Error('That module code already exists in your plan.')
    linked.add(m.courseId)
    codes.add(code)
    byId.set(m.id,m)
  }
  // A topological traversal catches indirect cycles, including in imported plans.
  const dependents = new Map(modules.map(m=>[m.id,[]]))
  const pending = new Map()
  const queue = []
  for(const m of modules){
    for (const id of m.requires) {
      if (!byId.has(id)) throw new Error('A prerequisite is missing from your degree plan.')
      dependents.get(id).push(m.id)
    }
    pending.set(m.id,m.requires.length)
    if(!m.requires.length) queue.push(m.id)
  }
  for(const id of queue){
    for(const next of dependents.get(id)){
      const left = pending.get(next)-1
      pending.set(next,left)
      if (!left) queue.push(next)
    }
  }
  if (queue.length!==modules.length) throw new Error('These prerequisites create a loop. Remove the circular dependency.')
}

export function removeModule(degree,id){
  return {...degree,modules:degree.modules.filter(m=>m.id!==id).map(m=>({...m,requires:m.requires.filter(req=>req!==id)}))}
}

const credits = modules => modules.reduce((n,m)=>n+Math.round(m.credits*100),0)/100
const balance = (goal,have) => Math.max(0, Math.round((goal-have)*100)/100)

export function degreeReport(degree=emptyDegree) {
  const {target,modules,requirements}=degree
  const byId=new Map(modules.map(m=>[m.id,m]))
  const passed=modules.filter(m=>m.completed)
  const coreLeft=modules.filter(m=>m.kind==='core'&&!m.completed)
  const earned=credits(passed)
  const planned=credits(modules)
  const remaining=target?balance(target,earned):null
  const unplanned=target?balance(target,planned):null
  const outstanding=requirements.filter(r=>!r.done)
  const rows=modules.map(module=>{
    const prerequisites=module.requires.map(id=>byId.get(id))
    const missing=prerequisites.filter(m=>!m.completed)
    const unlocks=modules.filter(m=>m.requires.includes(module.id)&&!m.completed)
    return {module,prerequisites,missing,unlocks}
  })
  return {earned,planned,remaining,unplanned,passed,coreLeft,outstanding,rows,
    met:remaining===0&&!coreLeft.length&&!outstanding.length}
}
