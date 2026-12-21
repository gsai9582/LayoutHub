import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, mkdirSync } from 'node:fs'
import { join,resolve } from 'node:path'
import { homedir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'

const empty = {items:[],done:{},lists:[],dark:false}
const text=(s,max)=>typeof s==='string' && s.length<=max
const fields=['id','path','name','area','cat','type','reason','size','before','state']
const statuses=['To sort','Organized','Review','Approved','Removed']
function valid(data,previous,decision){
  if(!data || !Array.isArray(data.items)||!Array.isArray(data.lists)||typeof data.dark!=='boolean'||!data.done||typeof data.done!=='object'||Array.isArray(data.done))return false
  if(!Object.entries(data.done).every(([k,v])=>/^[0-4]-[0-3]$/.test(k)&&typeof v==='boolean'))return false
  if(!data.lists.every(x=>x&&[0,1,2,3].includes(x.i)&&text(x.date,60)&&Array.isArray(x.checks)&&x.checks.length<=3&&x.checks.every(y=>y===null||typeof y==='boolean')))return false
  const old=new Map(previous.items.map(x=>[x.id,x])),seen=new Set()
  let approvals=0
  for(const x of data.items){
    if(!x||!text(x.id,36)||!/^[-a-f0-9]{36}$/i.test(x.id)||seen.has(x.id)||!text(x.name,512)||!x.name.trim()||!text(x.path,32768))return false
    seen.add(x.id)
    if(Object.keys(x).some(k=>!fields.includes(k))||!(x.size===undefined||Number.isSafeInteger(x.size)&&x.size>=0))return false
    if(!['File','Folder','Desktop item','App'].includes(x.type)||
      !['Documents','Pictures','Videos','Projects','Music','Archives','Installers','Other','Apps'].includes(x.cat)||
      !['Unassigned','Personal','Academic','Internship','Hackathon','Placement','Software development'].includes(x.area)||
      !['None','Possible duplicate','Temporary','Possibly obsolete','Unwanted app','Other removal'].includes(x.reason)||
      !statuses.includes(x.state))return false
    const prior=old.get(x.id)
    if(!prior){if(x.before!==x.state||statuses.indexOf(x.state)>2)return false;continue}
    if(x.before!==prior.before)return false
    if(['Approved','Removed'].includes(x.state)){
      if(fields.some(k=>k!=='state'&&prior[k]!==x[k]))return false
      if(prior.state!==x.state){
        if(prior.state!==(x.state==='Approved'?'Review':'Approved')||decision!==x.id)return false
        approvals++
      }
    }
    if(prior.state==='Removed'&&!['Removed','To sort'].includes(x.state))return false
  }
  return approvals<=1&&previous.items.every(x=>seen.has(x.id))
}
export function backend(file){
  const db=new DatabaseSync(file)
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS workspace(id INTEGER PRIMARY KEY,rev INTEGER NOT NULL,body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS history(rev INTEGER PRIMARY KEY,created TEXT DEFAULT CURRENT_TIMESTAMP,items INTEGER,decision TEXT);`)
  db.prepare('INSERT OR IGNORE INTO workspace VALUES(1,0,?)').run(JSON.stringify(empty))
  const read=()=>{const r=db.prepare('SELECT * FROM workspace WHERE id=1').get();return {rev:r.rev,data:JSON.parse(r.body)}}
  function commit(payload){
    const current=read()
    if(payload?.rev!==current.rev)return 409
    if(!valid(payload.data,current.data,payload.decision))return 422
    const d=payload.data
    db.exec('BEGIN IMMEDIATE')
    try{
      const updated=db.prepare('UPDATE workspace SET rev=rev+1,body=? WHERE id=1 AND rev=?').run(JSON.stringify({items:d.items,done:d.done,lists:d.lists,dark:d.dark}),current.rev)
      if(!updated.changes){db.exec('ROLLBACK');return 409}
      const change=d.items.find(x=>x.id===payload.decision)
      db.prepare('INSERT INTO history(rev,items,decision) VALUES(?,?,?)').run(current.rev+1,d.items.length,change?change.id+' '+change.state:null)
      db.exec('COMMIT')
      return 200
    }catch(e){db.exec('ROLLBACK');throw e}
  }
  const key=randomBytes(32).toString('hex'),clients=new Set()
  const html=readFileSync(new URL('./index.html',import.meta.url),'utf8').replace('<script>','<script>window.connectedHub=true;</script><script>')
  const server=createServer(async(req,res)=>{
    const host='127.0.0.1:'+server.address().port
    const reply=(status,obj)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(obj))}
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
    if(req.headers.host!==host||req.headers.origin&&req.headers.origin!=='http://'+host||['cross-site','same-site'].includes(req.headers['sec-fetch-site']))return reply(403,{})
    if(req.method==='GET'&&req.url==='/'){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Set-Cookie':'lh='+key+'; HttpOnly; SameSite=Strict; Path=/'})
      return res.end(html)
    }
    if(!req.headers.cookie?.split('; ').includes('lh='+key))return reply(401,{})
    if(req.method==='GET'&&req.url==='/api/events'){
      res.writeHead(200,{'Content-Type':'text/event-stream','Connection':'keep-alive'})
      clients.add(res);res.write('data: '+read().rev+'\n\n')
      res.on('close',()=>clients.delete(res));return
    }
    if(req.method==='GET'&&req.url==='/api/workspace')return reply(200,read())
    if(req.method==='GET'&&req.url==='/api/history')return reply(200,db.prepare('SELECT * FROM history ORDER BY rev DESC LIMIT 100').all())
    if(req.method!=='PUT'||req.url!=='/api/workspace')return reply(404,{})
    if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')return reply(403,{})
    let payload
    try{
      const chunks=[];let bytes=0
      for await(const chunk of req){bytes+=chunk.length;if(bytes>33554432)return reply(413,{});chunks.push(chunk)}
      payload=JSON.parse(Buffer.concat(chunks).toString())
    }catch{return reply(400,{})}
    try{
      const status=commit(payload)
      if(status===200)for(const client of clients)client.write('data: '+(payload.rev+1)+'\n\n')
      reply(status,{rev:status===200?payload.rev+1:null})
    }catch{reply(500,{})}
  })
  server.on('close',()=>db.close())
  return {server,read,commit}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const dir=join(process.env.LOCALAPPDATA||homedir(),'LayoutHub')
  mkdirSync(dir,{recursive:true})
  const {server}=backend(process.argv.includes('--audit')?resolve('LaptopAudit.sqlite'):join(dir,'organizer.sqlite'))
  const port=process.argv.includes('--audit')?4189:4178
  server.listen(port,'127.0.0.1',()=>{
    const url='http://127.0.0.1:'+port+'/'
    console.log('LayoutHub ready at '+url)
    if(process.platform==='win32' && process.argv.includes('--open'))
      spawn('explorer.exe',[url]).on('error',()=>console.log('Open the address above in your browser.'))
  })
}
