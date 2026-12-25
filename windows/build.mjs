import {build} from 'vite'
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs'
import {zipSync} from 'fflate'
import {join} from 'node:path'

// Build one offline page. Local files cannot fetch modules or workers by path.
const result = await build({
  configFile:false, base:'./', logLevel:'warn',
  build:{write:false, assetsInlineLimit:()=>true, cssCodeSplit:false,
    modulePreload:false, rolldownOptions:{output:{codeSplitting:false}}}
})
const files=result.output
const js=files.filter(f=>f.type==='chunk')
if(js.length!==1)throw Error('Expected one script')
const image=(file,type)=>'data:image/'+type+';base64,'+readFileSync('public/'+file).toString('base64')
const css=files.find(f=>f.fileName.endsWith('.css')).source
  .replace(/(?:\.\.\/|\.\/|\/)(?:orion\.svg|campus\.webp)/g,file=>file.endsWith('.svg')?image('orion.svg','svg+xml'):image('campus.webp','webp'))
const html=readFileSync('index.html','utf8')
  .replace(/\s*<link rel="(manifest|apple-touch-icon)"[^>]+>/g,'')
  .replace('./orion.svg',image('orion.svg','svg+xml'))
  .replace('</head>',()=>'<style>'+css+'</style></head>')
  .replace(/<script type="module"[^>]+><\/script>/,()=>'<script type="module">'+js[0].code.replace(/<\/script/gi,'<\\/script')+'</script>')
if(/(?:src|href)="\.\//.test(html.split('<script')[0])||/url\(\s*["']?(?:\/|\.\/)/.test(css))throw Error('Offline assets unresolved')
const out='output/Windows'
mkdirSync(out,{recursive:true})
writeFileSync(join(out,'Orion.html'),html)
const contents={'Orion.html':new TextEncoder().encode(html),'Third-party notices.txt':readFileSync('public/third-party.txt')}
writeFileSync(join(out,'Third-party notices.txt'),contents['Third-party notices.txt'])
for (const name of ['Orion.cs','Install Orion.cmd','Read me.txt','Orion.ico']){
  const data=readFileSync(join('windows',name))
  contents[name]=name.endsWith('.ico')?data:Buffer.from(data.toString().replace(/\r?\n/g,'\r\n'))
  writeFileSync(join(out,name),contents[name])
}
writeFileSync('output/Orion-Windows.zip',zipSync(contents,{level:6}))
console.log('Built output/Orion-Windows.zip')
