// One private workspace per deployment. Serve the PWA and API together.
import {createServer} from 'node:http'
import {randomUUID,timingSafeEqual,createHash} from 'node:crypto'
import {readFileSync,writeFileSync,renameSync,mkdirSync,readdirSync} from 'node:fs'
import {join,extname,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const types={'.html':'text/html','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.txt':'text/plain'}
const digest=s=>createHash('sha256').update(s).digest()
const limit=64*1024*1024
export function syncServer({token,folder,origin,site='dist'}){
  if(!token || !/^[a-zA-Z0-9_-]{32,128}$/.test(token))throw Error('Set STUDYHALL_TOKEN to a random 32–128 character base64url key.')
  if(!origin||new URL(origin).origin!==origin)throw Error('Set PUBLIC_ORIGIN to the full web origin without a trailing slash.')
  const secret=digest('Bearer '+token)
  const allowed=new Set([origin,'http://127.0.0.1:48376'])
  const files=new Map()
  if(site){
    for(const path of readdirSync(site,{recursive:true})){
      if(types[extname(path)])files.set('/'+path,readFileSync(join(site,path)))
    }
  }
  mkdirSync(folder,{recursive:true,mode:0o700})
  const path=join(folder,'workspace.bin')
  let revision='"empty"',body=null
  try{
    const saved=readFileSync(path)
    if(saved.indexOf(10)!==38)throw Error('Invalid sync storage')
    revision=saved.subarray(0,38).toString()
    body=saved.subarray(39)
  } catch(err){if(err.code!=='ENOENT')throw err}
  return createServer(async(req,res)=>{
    function end(status,content=''){res.writeHead(status);res.end(content)}
    try{
      res.setHeader('X-Content-Type-Options','nosniff')
      res.setHeader('Referrer-Policy','no-referrer')
      res.setHeader('X-Frame-Options','DENY')
      const route=req.url.split('?')[0]
      if(route!=='/api/workspace'){
        const file=route==='/'?'/index.html':route
        if(!files.has(file)||!['GET','HEAD'].includes(req.method))return end(404)
        res.setHeader('Content-Type',types[extname(file)])
        res.setHeader('Cache-Control','no-cache')
        return end(200,files.get(file))
      }
      res.setHeader('Cache-Control','private, no-store')
      if(req.headers.origin){
        if(!allowed.has(req.headers.origin))return end(403)
        res.setHeader('Access-Control-Allow-Origin',req.headers.origin)
        res.setHeader('Access-Control-Expose-Headers','ETag')
        res.setHeader('Vary','Origin')
      }
      if(req.method==='OPTIONS'){
        res.setHeader('Access-Control-Allow-Headers','authorization, if-match, content-type')
        res.setHeader('Access-Control-Allow-Methods','HEAD, GET, PUT')
        return end(204)
      }
      if(!timingSafeEqual(secret,digest(req.headers.authorization||'')))return end(401)
      res.setHeader('ETag',revision)
      if(req.method==='HEAD')return end(200)
      if(req.method==='GET'){
        res.setHeader('Content-Type','application/octet-stream')
        return body?end(200,body):end(204)
      }
      if(req.method!=='PUT')return end(405)
      if(req.headers['if-match']!==revision)return end(412)
      if(+req.headers['content-length']>limit)return end(413)
      let size=0
      const parts=[]
      for await(const part of req){
        size+=part.length
        if(size>limit)return end(413)
        parts.push(part)
      }
      if(!size)return end(400)
      // Recheck after reading the body in case a second device wrote first.
      if(req.headers['if-match']!==revision)return end(412)
      const next='"'+randomUUID()+'"'
      const bytes=Buffer.concat(parts)
      writeFileSync(path+'.tmp',Buffer.concat([Buffer.from(next+'\n'),bytes]),{mode:0o600,flush:true})
      renameSync(path+'.tmp',path)
      revision=next
      body=bytes
      res.setHeader('ETag',revision)
      end(204)
    }catch{if(!res.headersSent)end(500);else res.destroy()}
  })
}
if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const port=Number(process.env.PORT||8787), host=process.env.HOST||'127.0.0.1'
  const origin=process.env.PUBLIC_ORIGIN||'http://127.0.0.1:'+port
  const folder=process.env.STUDYHALL_DATA||'.studyhall-data'
  syncServer({token:process.env.STUDYHALL_TOKEN,folder,origin}).listen(port,host,()=>console.log('Orion sync listening on '+origin))
}
