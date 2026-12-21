import test from 'node:test'
import assert from 'node:assert/strict'
import { backend } from './server.mjs'
import { mkdtempSync,readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
test('dashboard syntax',()=>{new Function(readFileSync('index.html','utf8').split('<script>')[1].split('</script>')[0])})
test('SQLite persistence, stale writes, approval integrity and recovery',()=>{
 const path=join(mkdtempSync(join(tmpdir(),'hub-')),'test.db')
 const app=backend(path),p=app.read()
 const x={id:randomUUID(),name:'copy.tmp',path:'Desktop/copy.tmp',area:'Personal',cat:'Other',type:'File',reason:'Temporary',state:'Review',before:'Review'}
 p.data.items.push(x);p.data.done['0-1']=true;p.data.lists.push({i:0,checks:[true],date:'today'})
 assert.equal(app.commit(p),200)
 assert.equal(app.commit(p),409)
 p.rev++;x.state='Removed';assert.equal(app.commit(p),422)
 x.state='Approved';assert.equal(app.commit(p),422)
 p.decision=x.id;assert.equal(app.commit(p),200)
 p.rev++;x.name='changed';x.state='Removed';assert.equal(app.commit(p),422)
 x.name='copy.tmp';assert.equal(app.commit(p),200)
 p.rev++;x.state='To sort';assert.equal(app.commit(p),200)
 p.rev++;assert.equal(app.commit({...p,data:{...p.data,items:[]}}),422)
 app.server.emit('close')
 const again=backend(path);assert.deepEqual(again.read().data,p.data);again.server.emit('close')
})
test('HTTP cookie, cross-origin denial, live events and saved checklist',async t=>{
 const {server}=backend(':memory:')
 server.listen(0,'127.0.0.1');await once(server,'listening')
 t.after(()=>{server.closeAllConnections();server.close()})
 const origin='http://127.0.0.1:'+server.address().port
 const get=(path,options={})=>fetch(origin+path,{signal:AbortSignal.timeout(4000),...options})
 const home=await get('/');assert.match(await home.text(),/window.connectedHub=true/)
 const headers={cookie:home.headers.get('set-cookie').split(';')[0],origin,'Content-Type':'application/json'}
 const url='/api/workspace'
 assert.equal((await get(url)).status,401)
 assert.equal((await get(url,{headers:{...headers,origin:'https://invalid.example'}})).status,403)
 const events=(await get('/api/events',{headers})).body.getReader()
 await events.read()
 const state=await (await get(url,{headers})).json();state.data.done['0-1']=true
 assert.equal((await get(url,{headers,method:'PUT',body:JSON.stringify(state)})).status,200)
 assert.match(new TextDecoder().decode((await events.read()).value),/data: 1/)
 await events.cancel()
 assert.equal((await (await get(url,{headers})).json()).data.done['0-1'],true)
})
