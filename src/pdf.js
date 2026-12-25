import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

// The single-file Windows build carries the worker inside the app.
if(worker.startsWith('data:')){
  const binary=atob(worker.slice(worker.indexOf(',')+1))
  const bytes=new Uint8Array(binary.length)
  for(let i=0;i<bytes.length;i++)bytes[i]=binary.charCodeAt(i)
  GlobalWorkerOptions.workerSrc=URL.createObjectURL(new Blob([bytes],{type:'text/javascript'}))
}else GlobalWorkerOptions.workerSrc = worker

// Group text on the same baseline even when PDF tables store columns separately.
export function pageText(items) {
  const lines = []
  const words = items.filter(x => x.str?.trim()).sort((a, b) => b.transform[5] - a.transform[5])
  for (const item of words) {
    const y = item.transform[5], x = item.transform[4]
    let row = lines.at(-1)
    if (!row || row.y - y > Math.max(2.4, item.height * 0.35)) {
      row = { y, pieces: [] }
      lines.push(row)
    }
    row.pieces.push({ x, end: x + item.width, size: item.height, text: item.str })
  }
  return lines.map(({ pieces }) => {
    pieces.sort((a, b) => a.x - b.x)
    return pieces.map((p, i) => (i && p.x - pieces[i-1].end > p.size * 0.13 ? ' ' : '') + p.text)
      .join('').replace(/\s+/g, ' ').trim()
  }).join('\n')
}

export async function pdfText(file, progress) {
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), useWorkerFetch: false, disableFontFace: true })
  try {
    const pdf = await task.promise
    const pages = []
    for (let n = 1; n <= pdf.numPages; n++) {
      progress(n, pdf.numPages)
      const page = await pdf.getPage(n)
      pages.push(pageText((await page.getTextContent()).items))
      page.cleanup()
    }
    return pages.join('\n\n')
  } finally { await task.destroy() }
}
