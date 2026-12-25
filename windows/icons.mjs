import {readFileSync,writeFileSync} from 'node:fs'
import {Resvg} from '@resvg/resvg-js'

export function raster(svg,size){
  return new Resvg(svg,{fitTo:{mode:'width',value:size}}).render().asPng()
}

if (process.argv[1] && import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href) {
  const choice=process.argv[2] ?? 'iris'
  if(!['iris','north','atlas','aperture','belt'].includes(choice))throw Error('Unknown Orion mark')
  const source=choice==='iris' ? 'aperture-variations/C2-iris' : choice
  const mark=readFileSync('docs/logos/'+source+'.svg','utf8')
  const icon='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><defs><linearGradient id="sky" x2=".75" y2="1"><stop stop-color="#123659"/><stop offset="1" stop-color="#051427"/></linearGradient><linearGradient id="ice" gradientUnits="userSpaceOnUse" x1="25" y1="0" x2="75" y2="100"><stop stop-color="#c7f4ff"/><stop offset=".52" stop-color="#82dbff"/><stop offset="1" stop-color="#4bb7ef"/></linearGradient></defs><path d="M0 0H512V512H0Z" fill="url(#sky)"/><g transform="translate(81 81) scale(3.5)" fill="url(#ice)">'+mark.substring(mark.indexOf('>')+1,mark.lastIndexOf('</svg>'))+'</g></svg>'
  const sizes=[16,24,32,48,64,128,256]
  const pngs=sizes.map(n=>raster(icon,n))
  const header=Buffer.alloc(6+16*sizes.length)
  header.writeUInt16LE(1,2)
  header.writeUInt16LE(sizes.length,4)
  let position=header.length
  for(const [i,n] of sizes.entries()){
    const start=6+16*i
    header[start]=header[start+1]=n%256
    header.writeUInt16LE(1,start+4)
    header.writeUInt16LE(32,start+6)
    header.writeUInt32LE(pngs[i].length,start+8)
    header.writeUInt32LE(position,start+12)
    position+=pngs[i].length
  }
  writeFileSync('windows/Orion.ico',Buffer.concat([header,...pngs]))
  writeFileSync('public/orion.svg',mark)
  writeFileSync('public/app-icon.svg',icon)
  for(const size of [180,192,512])writeFileSync('public/icon-'+size+'.png',raster(icon,size))
}
