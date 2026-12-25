import {dayKey,shift,weekday} from './academics.js'
import {degreeDemo} from './degree.js'

export function demoData(now=new Date()){
  const today=dayKey(now)
  const term='Semester 2, '+now.getFullYear()
  const past='Semester 1, '+now.getFullYear()
  const course=(id,name,code,color,topics,n,extra={})=>({
    id,name,shortName:name,code,color,term,rule:'weighted',notes:'',threshold:40,goal:65,examMin:40,caWeight:50,
    chapters:topics.map(([title,...topics],i)=>({id:id+i,title,topics,studied:topics.slice(0,Math.max(0,n-3*i)),done:n>=3*i+topics.length})),...extra
  })
  const courses=[
    course('math','Applied Mathematics','MTH 204','blue',[
      ['Series','Convergence tests','Power series','Taylor polynomials'],['Multivariate calculus','Partial derivatives','Gradient vectors','Critical points'],['Optimisation','Local extrema','Constrained optimisation','Lagrange multipliers']],4),
    course('stat','Statistical Inference','STA 210','green',[
      ['Estimation','Sampling distributions','Point estimates','Confidence intervals'],['Hypothesis testing','Type I and II errors','Significance levels','Power analysis']],3),
    course('code','Data Structures','CSC 202','orange',[
      ['Linear structures','Arrays','Stacks','Queues'],['Trees','Tree traversal','Binary search trees','Balancing trees']],2,{difficulty:3}),
    course('old','Linear Algebra','MTH 101','orange',[['Matrices','Determinants','Eigenvalues','Inverses']],3,{term:past})
  ]
  courses[0].chapters[0].mastery = {'Convergence tests': 5, 'Power series': 4, 'Taylor polynomials': 3}
  courses[0].chapters[1].mastery = {'Partial derivatives': 4, 'Gradient vectors': 1}
  courses[2].chapters[0].mastery = {'Arrays': 3, 'Stacks': 2}
  const entries=[]
  function add(courseId,title,type,offset,weight,score=null,time='10:00'){
    entries.push({id:'demo-'+entries.length,courseId,title,type,date:shift(today,offset),time,endTime:'',venue:'Room 204',notes:'',weight,total:100,score,missed:false})
  }
  for(const [id,a,b,days] of [['math',76,82,3],['stat',68,72,1],['code',38,35,5],['old',73,79,-75]]){
    add(id,'Test 1','Test',days-32,30,a)
    add(id,'Assignment 1','Assignment',days-15,30,b)
    add(id,({math:'Optimisation test',stat:'Sampling report',code:'Binary tree project'})[id]||'Test 2',id==='code'?'Project':id==='stat'?'Assignment':'Test',days,40,id==='old'?64:null,'15:30')
    add(id,'Final exam','Exam',days+8,0,id==='old'?80:null)
  }
  const classes=courses.slice(0,3).map((c,i)=>({id:'class-'+i,courseId:c.id,kind:i===1?'Tutorial':'Lecture',room:['Hall B','Lab 4','Studio 8'][i],
    from:shift(today,-45),until:shift(today,21),days:[weekday(today), (weekday(today)+i+2)%7],skip:[],start:['08:00','11:00','14:00'][i],end:['09:30','12:00','15:30'][i]}))
  const studyHistory = [
    [0, 30, 'math', 'math0', 'Power series'],
    [-1, 60, 'stat', 'stat0', 'Confidence intervals'],
    [-2, 30, 'code', 'code0', 'Stacks'],
    [-3, 45, 'math', 'math0', 'Power series'],
    [-4, 30, 'code', 'code0', 'Arrays'],
    [-5, 60, 'math', 'math0', 'Convergence tests'],
    [-7, 30, 'stat', 'stat0', 'Point estimates'],
    [-9, 60, 'math', 'math1', 'Partial derivatives'],
    [-10, 30, 'code', 'code0', 'Stacks'],
    [-12, 90, 'math', 'math0', 'Taylor polynomials'],
    [-14, 30, 'stat', 'stat0', 'Sampling distributions'],
    [-18, 60, 'code', 'code0', 'Arrays'],
  ].map(([offset, minutes, courseId, chapterId, topic], i) => ({
    id: 'demo-study-' + i,
    date: shift(today, offset),
    completedOn: shift(today, offset),
    courseId, chapterId, topic, entryId: '',
    kind: i % 3 === 0 ? 'review' : 'learn',
    minutes, updatedTopic: true,
  }))
  const notes = [
    {
      id: 'demo-note-1', courseId: 'math', chapterId: 'math1',
      title: 'Gradient & directional derivatives',
      updatedAt: new Date(now.getTime() - 3600000).toISOString(),
      body: '## Definition\n\nFor a differentiable scalar field $f(x, y, z)$, the gradient points in the direction of steepest ascent:\n\n$$\\nabla f = \\left( \\frac{\\partial f}{\\partial x}, \\frac{\\partial f}{\\partial y}, \\frac{\\partial f}{\\partial z} \\right)$$\n\n### Directional derivative\n\nAlong a unit vector $\\mathbf{u}$:\n\n$$D_{\\mathbf{u}} f = \\nabla f \\cdot \\mathbf{u} = \\|\\nabla f\\| \\cos \\theta$$\n\n- Maximum rate of increase occurs when $\\theta = 0$.\n- Tangent plane at $(x_0, y_0, z_0)$ satisfies $\\nabla f(x_0, y_0, z_0) \\cdot (\\mathbf{r} - \\mathbf{r}_0) = 0$.',
    },
    {
      id: 'demo-note-2', courseId: 'stat', chapterId: 'stat0',
      title: 'Confidence interval cheat sheet',
      updatedAt: new Date(now.getTime() - 86400000).toISOString(),
      body: 'For a population mean with known variance $\\sigma^2$:\n\n$$\\bar{x} \\pm z_{\\alpha/2} \\frac{\\sigma}{\\sqrt{n}}$$\n\nWhen $\\sigma$ is unknown and $n$ is small, use $t_{n-1, \\alpha/2}$ with sample standard deviation $s$.',
    },
  ]
  return {courses,entries,classes,activeId:'math',archivedTerms:[past],term,studyTerm:term,school:'Example University',program:'Data Science',contacts:[],
    studyPrefs:{dailyMinutes:[60,90,90,90,90,90,60],sessionMinutes:30,goalMinutes:30},
    studyHistory,
    studyQueue:[{id:'demo-missed-1',courseId:'code',chapterId:'code0',topic:'Queues',entryId:'',kind:'learn',date:shift(today,-2),minutes:30}],
    degree:degreeDemo(courses),
    notes,
    cards:[{id:'demo-card',courseId:'math',front:'What does the gradient of a scalar function represent?',back:'The direction of steepest increase. Its magnitude is the maximum directional derivative.',topic:'Gradient vectors',due:today,gap:0,reviews:0}],
    attempts:[
      {id:'demo-paper',courseId:'math',paper:'Practice exam A',date:shift(today,-1),score:32,total:50,weak:['Gradient vectors'],notes:'Sketch the level curves first.',timed:true,durationMinutes:90,usedMinutes:84},
      {id:'demo-paper-2',courseId:'math',paper:'Practice exam B',date:shift(today,-6),score:36,total:50,weak:['Taylor polynomials'],notes:'Watch remainder term signs.'},
    ]}
}
