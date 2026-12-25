import React, {useState} from 'react'
import { ArrowRight, ArrowLeft, BookOpen, FileUp, ChartNoAxesCombined, Bell, ListChecks, Share2, FolderOpen, Palette, Download, RotateCcw, ContactRound, Cloud, CalendarDays, Timer, Search, Trash2 } from 'lucide-react'
import {useDashboard, storeKey} from './model'

const tourKey = 'studyhall:welcome'
export function firstVisit() {
  try { return !localStorage.getItem(tourKey) && !localStorage.getItem(storeKey) }
  catch { return true }
}
export function finishTour() {
  try { localStorage.setItem(tourKey, 'seen') } catch { /* Temporary session */ }
}

const steps = [
  [FileUp, 'Bring in your courses', 'Upload a PDF, Word document or shared course file. Review the extracted dates, lecturer details and grading rules. When your outline changes, choose Update to keep your marks and progress.'],
  [ChartNoAxesCombined, 'See what you need to pass', 'Use Add entry for tests, projects and exams. Enter marks as they arrive. Gradebook updates your continuous assessment (CA) and pass targets. Try possible scores in the What-if calculator.'],
  [CalendarDays, 'Make a timetable you can follow', 'Add recurring classes and rooms in Timetable. Use the bell for preset or custom reminders. Widgets shows today’s classes, study sessions and deadlines in one compact view.'],
  [ListChecks, 'Build a study routine', 'Tick studied topics in Chapters. Set your availability and course difficulty in Study planner. Start a focus timer from a recommendation, then finish the lesson to record progress.'],
  [BookOpen, 'Practise before the exam', 'Save past papers in Resources. In Practice, log each score, flag weak topics and write flashcards. The planner gives flagged topics higher priority. Add an exam date to start the countdown.'],
  [Share2, 'Share a course safely', 'Choose Share course on the course overview. Classmates get the schedule, chapters and grading rules without your marks. Keep full backups private because they include your grades, contacts and files.'],
  [Cloud, 'Sync across devices', 'Back up first. In Settings → Cloud sync, choose a private drive folder on your main device. Wait for Orion.sync.zip to appear on the other device, then link the same folder and choose Use cloud copy. Without folder access, use Restore or a private server.'],
  [Palette, 'Make Orion yours', 'Choose a theme in Settings. Archive completed semesters to compare results later. The Guide includes setup help, shortcuts and this tour. You can also try the interactive demo without changing your courses.'],
]
export function Tour() {
  const [step,setStep] = useState(0)
  const {close, open, switchDemo, demo, data} = useDashboard()
  const [Icon, title, body] = steps[step]
  const last = step === steps.length - 1
  return <div className="tour">
    <div className="banner"><span><Icon size={34}/></span></div>
    <div aria-live="polite">
      <small>Quick tour · {step+1} of {steps.length}</small>
      <h3>{title}</h3><p>{step===0 && data.courses[0]?.id==='calc' && data.courses[0].example!==false && 'Calculus II is a preview. It disappears when you leave the tour. '}{body}</p>
    </div>
    {!demo&&step===0&&<button className="text-link demo-launch" onClick={()=>{close(); switchDemo()}}>Try interactive demo <ArrowRight size={14}/></button>}
    <div className="tour-steps">{steps.map(([,name], i) => <button key={name} title={name} aria-label={name}
      aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)}/>)}</div>
    <div className="actions">
      {step > 0 && <button className="icon" aria-label="Previous step" onClick={() => setStep(step-1)}><ArrowLeft/></button>}
      <button className="text-link skip-tour" onClick={close}>{last ? 'Explore app' : 'Skip tour'}</button>
      <button className="primary" onClick={() => {
        if (last) {close(); open('upload')} else setStep(step+1)
      }}>{last ? 'Upload outline' : 'Next'}<ArrowRight size={16}/></button>
    </div>
  </div>
}

const help = [
  [Cloud,'Connect your devices','In Settings → Cloud sync, choose a private folder on your drive. Start with the device holding your data. Wait for Orion.sync.zip to arrive before choosing the same folder elsewhere. Older linked folders keep Studyhall.sync.zip. Wait for your drive to finish before switching. If both copies change, export backups before picking one to keep. Without folder access, use Restore or connect a private server.','Cloud sync','cloud'],
  [Download,'Automatic backups and recovery','Orion stores rolling local recovery snapshots in your browser and takes a safety point before deleting a course, restoring a backup or pulling cloud sync changes. Attached files are preserved inside snapshots and restored with fresh IDs. Manage, restore or export snapshots under Settings.','Settings','settings'],
  [ListChecks,'Adaptive planning, mastery and streaks','Missed study sessions automatically roll into the next seven days until completed or dismissed. Rate each topic from Unfamiliar to Mastered in Chapters to steer revision priority. Set your daily study goal in Study planner → Availability to track streaks and your 16-week activity heatmap.','Study planner'],
  [ChartNoAxesCombined,'Academic risk, analytics and workload forecast','Open Insights to spot eligibility risks, steep drops, weak areas and upcoming Heavy or Peak weeks. Compare marks over time against your thresholds, inspect consistency and review practice paper trends separately from CA.','Insights'],
  [BookOpen,'Degree progress and prerequisites','Track earned credits, planned modules, core requirements and graduation milestones in Degree. Select any module in the prerequisite pathway to see what it requires and what it unlocks. Circular prerequisites are blocked automatically.','Degree'],
  [BookOpen,'Markdown notes with equations','Write lecture summaries offline in Notes with Markdown formatting and LaTeX math ($x^2$ inline, $$...$$ block). Raw HTML is disabled for safety. Link notes to courses and chapters, export any note as Markdown, or highlight a section or equation and click Selection → Card to turn it into a flashcard.','Notes'],
  [Timer,'Timed exam simulations','In Practice → Past papers, start a timed exam simulation with an optional pause lock and scratchpad. Finishing pre-fills a Timed attempt log without affecting CA marks.','Practice'],
  [Trash2,'Delete a course','On Semester, choose Manage under My courses. Choose Delete course and check the name before confirming. You can also delete from the course overview, even if it is your only course. Export a backup first to keep a copy.','Semester'],
  [Timer,'Run a focus session','Start the timer beside a planned session. Choose focus and break lengths. Pause when needed, then select Finish lesson to update your study history. Timers stay on this device.','Study planner'],
  [Search,'Command palette and shortcuts','Use the magnifying glass, Ctrl+K on Windows or ⌘K on Mac (or / outside inputs) to jump to pages, run actions or search records. Press C for Quick capture, N for Notes, and T to start a focus timer on your next recommended session.','Command palette','search'],
  [CalendarDays,'Use your calendar','Open Calendar to see deadlines alongside classes. Export the calendar to take upcoming events into your calendar app. Export again when dates change.','Calendar'],
  [ListChecks,'Set your timetable','Add recurring lectures and tutorials with rooms, times and date ranges. Click a class in the week view to skip a date. Open Recurring classes to restore it.','Timetable'],
  [BookOpen,'Revise with flashcards','Select a studied topic and write your own question and answer. Reveal the answer and rate your recall to set the next interval.','Practice'],
  [BookOpen,'Track past papers','In Practice → Past papers, choose a course and log each attempt after marking it yourself. The average and best cover all attempts for that course. Tick weak topics to raise their priority in the planner. Notes are for your reference. Edit earlier attempts to remove resolved flags. Practice scores never change CA.','Practice'],
  [ListChecks,'Study for an exam','Add an Exam with a date. The planner shows your countdown and suggested pace. Start a timer on a session to alternate focused work with short breaks. Finish lesson checks off that session.','Study planner'],
  [FolderOpen,'Compare semesters','Once you have more than one term, archive past semesters and compare marks against a selected term. Restore a semester to bring back its classes and alerts.','Archive'],
  [Bell,'Keep today visible','Widgets shows today’s sessions, classes and upcoming deadlines. Choose Pop out to open a compact window on desktop.','Widgets'],
  [ChartNoAxesCombined,'Choose a grading template','Expand University grading templates in the course editor. Pick a preset or enter your own university and template name, then save the rules for reuse. Verify any template against your module outline.','Add course','course'],
  [FileUp,'Update an outline','Upload the revision and choose an existing course. Review changed dates and link renamed assessments. Your marks, original totals and completed topics stay with the existing course.','Upload outline','upload'],
  [FileUp, 'Add your courses', 'Choose a PDF with selectable text, a Word file, plain text or a shared .course.json file. Check the term, dates and grading rules in the preview. For scanned pages, paste recognised text.', 'Upload outline', 'upload'],
  [ChartNoAxesCombined, 'Read your grades', 'Add your assessment dates and weights, then enter each mark and its total. A blank is pending. Zero counts. Current CA covers marked work. Needed per item estimates the same percentage on each remaining assessment. Try a score in the What-if calculator.', 'Gradebook'],
  [BookOpen, 'Keep track of topics', 'Expand a chapter and tick each topic you have studied. Tick the entire chapter to finish all its topics. When editing an assessment, select Chapters covered to focus revision.', 'Chapters'],
  [ListChecks, 'Plan your week', 'Open Availability and set minutes for each day, including zero for days off. Set course difficulty. The planner combines deadlines, weight, CA and unfinished topics. Check a session to finish it or uncheck to undo.', 'Study planner'],
  [Bell, 'Set deadline alerts', 'Use the bell to enable alerts. Combine presets or choose Custom, enter a lead time and press Add. Set a specific date and time on an individual entry. Mac alerts use system permission. On Windows and the web, keep Orion open or export upcoming alerts to your calendar.', 'Deadline reminders','reminders'],
  [FolderOpen, 'Organise study material', 'Save links and files by course or chapter. Open saved documents offline. Web links still need an internet connection. Use the search field to find a resource by title.', 'Resources'],
  [ContactRound, 'Reach a lecturer', 'Check the lecturer details imported with your outline or add them manually. Select a saved number or email to open your calling or email app.', 'Lecturers'],
  [Share2, 'Share with classmates', 'Open a course from Semester and choose Share course. Review the preview, then send the downloaded course file. Your classmate can open it in Upload outline. Personal backups include private data and should stay with you.', 'Share course','share'],
  [Palette, 'Customise Orion', 'Choose Light, Dark or System in Settings. Pick an accent or create a custom colour. Your appearance is saved on this device.', 'Appearance','settings'],
  [Download, 'Install and back up', 'For the web app, open Settings while online and wait for Available offline. Use your browser’s install action or Share → Add to Home Screen on iPhone. The Mac and Windows apps work offline from the start. Use cloud sync or export a backup to move between devices. Restore replaces existing data.', 'Settings','settings'],
]

export function Guide() {
  const {open,go} = useDashboard()
  return <div className="guide">
    <div className="page-heading"><h1>Orion guide</h1>
      <button className="outline" onClick={() => open('tour')}><RotateCcw size={15}/>Replay tour</button>
    </div>
    <div className="guide-items">{help.map(([Icon,title,body,action,modal]) =>
      <section className="panel" key={title}>
        <h2><Icon size={20}/>{title}</h2>
        <p>{body}</p>
        <button className="text-link" onClick={() => modal ? open(modal) : go(action)}>{action}<ArrowRight size={15}/></button>
      </section>)}</div>
  </div>
}
