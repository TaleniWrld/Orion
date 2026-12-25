import { test, expect } from '@playwright/test'

const palette = page => page.getByRole('listbox', { name: 'Command palette results' })
const pageNav = page => page.getByRole('navigation', { name: 'Pages' })

test.beforeEach(async ({ page }) => {
  await page.goto('./?demo')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
})

test('command palette jumps to a page and Cmd/Ctrl+K toggles it', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(palette(page)).toBeVisible()
  await page.keyboard.press('ControlOrMeta+k')
  await expect(palette(page)).toBeHidden()

  await page.keyboard.press('ControlOrMeta+k')
  await page.getByPlaceholder('Jump to pages, run actions, or search Orion…').fill('insights')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'Insights' })).toBeVisible()
})

test('Quick capture lists only active courses and Save & open shows the new note', async ({ page }) => {
  await page.keyboard.press('c')
  const course = page.getByRole('combobox', { name: 'Course (optional)' })
  await expect(course).toBeVisible()
  await expect(course.locator('option', { hasText: 'Linear Algebra' })).toHaveCount(0)

  await page.getByRole('textbox', { name: 'Title' }).fill('Chain rule')
  await page.getByRole('textbox', { name: 'Note (Markdown & LaTeX)' }).fill("$$\\frac{d}{dx} f(g(x)) = f'(g(x))\\,g'(x)$$")
  await page.getByRole('button', { name: 'Save & open' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Notes' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Note title' })).toHaveValue('Chain rule')
  await expect(page.locator('.notes-page .katex').first()).toBeVisible()
})

test('palette note results open that exact note', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByPlaceholder('Jump to pages, run actions, or search Orion…').fill('confidence interval')
  await palette(page).getByRole('option', { name: /Confidence interval cheat sheet/ }).click()
  await expect(page.getByRole('textbox', { name: 'Note title' })).toHaveValue('Confidence interval cheat sheet')
})

test('a flashcard made from a note links back to it and the note counts it', async ({ page }) => {
  await pageNav(page).getByRole('button', { name: 'Notes' }).click()
  const title = page.getByRole('textbox', { name: 'Note title' })
  await expect(title).toHaveValue('Gradient & directional derivatives')

  await page.locator('.notes-page textarea').evaluate(el => {
    const start = el.value.indexOf('$$')
    el.focus()
    el.setSelectionRange(start, el.value.indexOf('$$', start + 2) + 1)
  })
  await page.keyboard.press('Shift+ArrowRight')
  await page.getByRole('button', { name: 'Selection → Card' }).click()
  await expect(page.getByRole('textbox', { name: 'Question' })).toHaveValue('Write or explain: Gradient & directional derivatives')
  await expect(page.getByRole('textbox', { name: 'Answer' })).toHaveValue(/^\$\$[\s\S]*\$\$$/)
  await page.getByRole('button', { name: 'Save card' }).click()

  await page.getByRole('button', { name: '1 card' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Practice' })).toBeVisible()
  const fromNote = page.getByRole('button', { name: 'From note: Gradient & directional derivatives' })
  for (let i = 0; i < 5 && !(await fromNote.isVisible()); i++) {
    await page.getByRole('button', { name: 'Reveal answer' }).click()
    await page.locator('.ratings button', { hasText: 'easy' }).click()
  }
  await fromNote.click()
  await expect(title).toHaveValue('Gradient & directional derivatives')
})

test('every lazy-loaded page renders without errors', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  const headings = {
    'Study planner': 'Next seven days', Insights: 'Insights', Degree: 'Degree progress', Notes: 'Notes',
    Practice: 'Practice', Gradebook: 'Applied Mathematics', Resources: 'Study resources',
    Timetable: 'Weekly timetable', Archive: 'Semester archive',
  }
  for (const [name, heading] of Object.entries(headings)) {
    await pageNav(page).getByRole('button', { name, exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
  }
  expect(errors).toEqual([])
})
