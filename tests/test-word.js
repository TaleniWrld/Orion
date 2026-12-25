import test from 'node:test'
import assert from 'node:assert/strict'
import CFB from 'cfb'
import { strToU8, zipSync } from 'fflate'
import { wordText } from '../src/word.js'

function docx(body) {
  return new File([zipSync({
    'word/document.xml': strToU8(`<w:document><w:body>${body}</w:body></w:document>`),
    'word/comments.xml': strToU8('<w:t>Ignored comment</w:t>'),
    'word/vbaProject.bin': strToU8('Ignored macro content'),
  })], 'outline.docx')
}

function compound(streams) {
  const container = CFB.utils.cfb_new()
  for (const [name, bytes] of Object.entries(streams)) CFB.utils.cfb_add(container, name, bytes)
  return new File([CFB.write(container, { type: 'buffer' })], 'outline.doc')
}

test('DOCX joins split text runs, decodes entities and preserves one line per table row', async () => {
  const file = docx(`
    <w:p><w:r><w:t>Sta</w:t></w:r><w:r><w:t>tistics &amp; Data</w:t></w:r></w:p>
    <w:tbl>
      <w:tr><w:tc><w:p><w:t>Test 1</w:t></w:p></w:tc><w:tc><w:p><w:t>20 May</w:t></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:t>Test 2</w:t></w:p></w:tc><w:tc><w:p><w:t>23 May</w:t></w:p></w:tc></w:tr>
    </w:tbl>
    <w:p><w:instrText>HYPERLINK ignored</w:instrText><w:t>CA</w:t><w:tab/><w:t>&#x2265; 40%</w:t>
      <w:br/><w:t>Exam &#215; 0.50</w:t></w:p>`)
  assert.equal(await wordText(file), 'Statistics & Data\nTest 1 20 May\nTest 2 23 May\nCA ≥ 40%\nExam × 0.50')
})

test('Word 97 piece table restores logical order, handles both encodings, excludes comments', async () => {
  const body = Buffer.alloc(1024)
  body.writeUInt16LE(0xa5ec, 0)
  body.writeUInt16LE(0xc1, 2)
  const first = Buffer.from('Course\rTest 1\x07', 'latin1')
  const second = '14 May\x07\x07CA ≥ 45%\r'
  first.copy(body, 800)
  body.write(second + 'Private comment', 600, 'utf16le')
  const end = first.length + second.length
  body.writeUInt32LE(end, 76)

  const table = Buffer.alloc(128)
  const start = 12
  body.writeUInt32LE(start, 418)
  body.writeUInt32LE(38, 422)
  table[start] = 1 // formatting record preceding the piece table
  table.writeUInt16LE(2, start + 1)
  table[start + 5] = 2
  table.writeUInt32LE(28, start + 6)
  const pos = start + 10
  table.writeUInt32LE(first.length, pos + 4)
  table.writeUInt32LE(end + 15, pos + 8)
  table.writeUInt32LE(0x40000000 + 2 * 800, pos + 12 + 2)
  table.writeUInt32LE(600, pos + 20 + 2)
  const file = compound({ WordDocument: body, '0Table': table })
  assert.equal(await wordText(file), 'Course\nTest 1 14 May\nCA ≥ 45%')
})

test('RTF and HTML disguised as DOC only contribute visible text', async () => {
  const rtf = String.raw`{\rtf1\ansi{\fonttbl\f0 Ignored;}{\*\generator Hidden;}Test \'31\par CA \u8805? 40%}`
  assert.equal(await wordText(new File([rtf], 'class.doc')), 'Test 1\nCA ≥ 40%')
  const html = `<!DOCTYPE html><html><head><title>Hidden</title></head><body>
    <script>Ignored</script><p>Test&nbsp;dates</p><table><tr><td>Test 1</td>
    <td><a href="ignored">14 May</a></td></tr></table></body></html>`
  assert.equal(await wordText(new File([html], 'class.doc')), 'Test dates\nTest 1 14 May')
})

test('encrypted, unreadable and textless documents produce helpful errors', async () => {
  await assert.rejects(wordText(compound({ EncryptionInfo: Buffer.alloc(12) })), /password protected/)
  await assert.rejects(wordText(new File(['unsupported'], 'class.doc')), /Save a fresh .docx/)
  await assert.rejects(wordText(docx('<w:p><w:drawing/></w:p>')), /No readable text/)
})
