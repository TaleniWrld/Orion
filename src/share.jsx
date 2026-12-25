import React, {useState} from 'react'
import { Download, Share2 } from 'lucide-react'
import { useDashboard, download } from './model'
import { courseFile } from './sharing'

export function ShareCourse() {
  const {data, course, open} = useDashboard()
  const [id, setId] = useState(course.id)
  const [error, setError] = useState('')
  const selected = data.courses.find(c => c.id === id)
  const text = courseFile(data, id)
  const entries = data.entries.filter(e => e.courseId === id)
  const type = 'application/json'
  const filename = ((selected.code || selected.name).replace(/[^a-z0-9_-]+/gi, '-').slice(0,60) || 'Orion') + '.course.json'
  const files = [new File([text], filename, {type})]
  async function share() {
    try { await navigator.share({ files, title:selected.name }) }
    catch (err) { if (err.name !== 'AbortError') setError('Could not open the share sheet. Download the file to send it manually.') }
  }
  return <div className="stack">
    <label>Course to share<select value={id} onChange={e => setId(e.target.value)}>
      {data.courses.map(c => <option key={c.id} value={c.id}>{c.name} · {c.term || data.term}</option>)}
    </select></label>
    <p>Share the grading rules, chapters, topics and assessment schedule. Check names, venues and titles for personal details.</p>
    <details className="share-preview"><summary>Preview shared file · {entries.length} assessments · {selected.chapters.length} chapters</summary>
      <pre>{text}</pre></details>
    <p className="target-note">Your marks, missed work status, goal, study progress, files, notes, contacts and reminders stay private.</p>
    <p className="hint">Send the .course.json file to classmates. They can review it through Upload outline and save a separate copy.</p>
    {error && <p className="error">{error}</p>}
    <div className="actions">
      <button className="primary" onClick={() => download(filename,type,text)}><Download size={16}/>Download course</button>
      {navigator.canShare?.({files}) && <button className="outline" onClick={share}><Share2 size={16}/>Share file</button>}
    </div>
    <button className="text-link" onClick={() => open('upload')}>Import a shared course</button>
  </div>
}
