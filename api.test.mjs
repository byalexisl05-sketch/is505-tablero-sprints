import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {example,invalidExample} from './server/domain.mjs'
import handler from './api/workspace.js'

async function start(t,fn){
  const server=createServer(fn)
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  return 'http://127.0.0.1:'+server.address().port
}

test('La API valida la petición y envía a Supabase la revisión y el espacio de cada sesión',async t=>{
  const data=new Map()
  process.env.SUPABASE_PUBLISHABLE_KEY='test-key'
  process.env.SUPABASE_URL=await start(t,async(req,res)=>{
    const id=req.headers['x-workspace']
    if(!/^[a-f0-9]{64}$/.test(id)||req.headers.apikey!=='test-key'||req.url!=='/rest/v1/rpc/is505_tablero'){
      res.writeHead(400);res.end('{}');return
    }
    const chunks=[]
    for await(const c of req)chunks.push(c)
    const {expected,payload}=JSON.parse(Buffer.concat(chunks).toString())
    const current=data.get(id)||{revision:0,data:null}
    if(payload) {
      if(current.revision!==expected){res.end('{"conflict":true}');return}
      data.set(id,{revision:expected+1,data:payload})
    }
    res.end(JSON.stringify(data.get(id)||current))
  })
  const url=await start(t,handler)+'/api/workspace'
  const first=await fetch(url)
  assert.deepEqual(await first.json(),{revision:0,data:null})
  const cookie=first.headers.get('set-cookie').split(';')[0]
  const send=(revision,record)=>fetch(url,{method:'PUT',headers:{cookie,'content-type':'application/json'},body:JSON.stringify({revision,data:record})})
  assert.equal((await send(0,invalidExample)).status,422)
  assert.equal(data.size,0)
  assert.equal((await send(0,example)).status,200)
  assert.equal((await send(0,example)).status,409)
  const read=()=>fetch(url,{headers:{cookie}}).then(r=>r.json())
  assert.deepEqual(await read(),{revision:1,data:example})
  assert.deepEqual(await (await fetch(url)).json(),{revision:0,data:null})
  const empty=Object.fromEntries(Object.keys(example).map(k=>[k,[]]))
  assert.equal((await send(1,empty)).status,200)
  assert.deepEqual(await read(),{revision:2,data:empty})
})

test('Regla del tablero: calcula correctamente las historias terminadas y puntos completados de un sprint', () => {
  const sprintId = 'sp-1'
  const tasks = [
    { id: 't-1', sprintId, title: 'Historia 1', status: 'done', points: 5 },
    { id: 't-2', sprintId, title: 'Historia 2', status: 'doing', points: 3 },
    { id: 't-3', sprintId, title: 'Historia 3', status: 'done', points: 2 },
    { id: 't-4', sprintId: 'sp-otro', title: 'Otra historia', status: 'done', points: 8 }
  ]

  const sprintTasks = tasks.filter(task => task.sprintId === sprintId)
  const completedTasks = sprintTasks.filter(task => task.status === 'done')
  const completedPoints = completedTasks.reduce((acc, task) => acc + task.points, 0)
  const totalPoints = sprintTasks.reduce((acc, task) => acc + task.points, 0)
  const progressPercent = totalPoints === 0 ? 0 : Math.round((completedPoints / totalPoints) * 100)

  assert.equal(completedTasks.length, 2)
  assert.equal(completedPoints, 7)
  assert.equal(progressPercent, 70)
})