// Semester 2, 2026. Blank dates and marks are intentional.
// The 50% final goal is a planning target, not a university-wide pass rule.
const chapter = (id, title, topics) => ({ id, title, topics, done: false })

export const courses = [
  {
    id: 'calc',
    name: 'Calculus II',
    shortName: 'Calculus II',
    code: 'S3512MC',
    rule: 'calculus',
    color: 'violet',
    threshold: 40,
    goal: 50,
    caWeight: 50,
    examMin: 0,
    notes: 'Add the weekly tutorial tests for your group as dates become available. Missing two major tests prevents exam admission. A missed major test earns zero unless you submit valid documentation within three days. There are no retests.',
    chapters: [
      chapter('calc-1', 'Integration of real-valued functions', [
        'Antiderivatives and the link between differentiation and integration',
        'Definite and indefinite integrals, area under a curve and Riemann integrability',
        'Integration by inspection, substitution and parts',
        'Reduction formulas, partial fractions and trigonometric integrals',
        'Mean value theorem and convergence of improper integrals',
      ]),
      chapter('calc-2', 'Differential calculus in ℝⁿ', [
        'Partial derivatives, mixed derivatives and Schwarz’s theorem',
        'Differentiability and the sum, product and chain rules',
        'Higher derivatives and the Laplace and wave equations',
        'Directional derivatives, gradients, tangent planes and normal vectors',
      ]),
      chapter('calc-3', 'Taylor expansion', [
        'Taylor’s theorem and first- and second-order approximations',
        'Quadratic forms in two variables',
        'Classifying critical points and identifying local extrema',
      ]),
      chapter('calc-4', 'Riemann integration on compact intervals in ℝⁿ', [
        'Integrability criteria and the Fubini–Tonelli theorem',
        'Double integrals and changing the order of integration',
        'Coordinate changes and calculating areas and volumes',
        'Triple integrals',
      ]),
    ],
  },
]

function entry(courseId, id, type, title, details = {}) {
  return {
    id: `${courseId}-${id}`,
    courseId,
    title,
    type,
    date: '',
    time: '',
    endTime: '',
    venue: '',
    notes: '',
    score: null,
    total: 100,
    weight: 0,
    missed: false,
    ...details,
  }
}

const testRooms = 'W269, LH1, LH2, XB Hall, T205'
const calculusTest = (number, date) => entry('calc', `test-${number}`, 'Test', `Major test ${number}`, {
  date,
  time: '17:30',
  endTime: '19:30',
  venue: number === 3 ? testRooms : `Main Hall, ${testRooms}`,
})

export const entries = [
  calculusTest(1, '2026-08-21'),
  calculusTest(2, '2026-09-21'),
  calculusTest(3, '2026-10-15'),
  entry('calc', 'exam', 'Exam', 'Final exam', {
    notes: 'Three hours. The Exams Office will announce the date.',
  }),
]

// Older versions saved the tutorial in the personal workspace. Only discard
// a pristine copy. A student may have started using it as their real course.
export function personalWorkspace(data, defaultContacts = []) {
  const starter = data.courses.find(c => c.id === 'calc' && c.example !== false)
  if (!starter) return data
  const owned = key => (data[key] || []).filter(row => row.courseId === starter.id)
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const hasWork = !same(starter, courses[0]) || !same(owned('entries'), entries) ||
    (owned('contacts').length && !same(owned('contacts'), defaultContacts)) ||
    ['resources','classes','cards','attempts','studyHistory','notes'].some(key => owned(key).length) ||
    Boolean(data.degree?.modules?.length || data.degree?.requirements?.length || data.degree?.target)
  if (hasWork) {
    return {...data, courses:data.courses.map(c => c===starter ? {...c, example:false} : c)}
  }

  return withoutCourse(data,starter.id)
}

// Select another active course first. If only archived terms remain, make
// one term active to keep the workspace valid, as during tutorial cleanup.
export function withoutCourse(data,id) {
  if (!data.courses.some(c => c.id === id)) throw Error('This course no longer exists.')
  const remaining = data.courses.filter(c => c.id !== id)
  const active = remaining.filter(c => !data.archivedTerms?.includes(c.term || data.term))
  const selected = active.find(c => c.id === data.activeId) ||
    active.find(c => (c.term || data.term) === data.studyTerm) || active[0] || remaining[0]
  const term = selected?.term || data.term
  const next = {...data, courses:remaining, activeId:selected?.id ?? null, studyTerm:term}
  for (const key of ['entries','contacts','classes','cards','attempts','studyHistory','studyQueue','resources','notes']) {
    if (data[key]) next[key] = data[key].filter(record => record.courseId !== id)
  }
  if (data.degree?.modules?.some(m => m.courseId === id)) {
    next.degree = { ...data.degree, modules: data.degree.modules.map(m => m.courseId === id ? { ...m, courseId: '' } : m) }
  }
  if (data.archivedTerms) next.archivedTerms = data.archivedTerms.filter(t => t !== term && remaining.some(c => (c.term || data.term) === t))
  return next
}
