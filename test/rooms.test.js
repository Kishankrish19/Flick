const {test}=require('node:test')
const assert=require('node:assert/strict')
const {spawn}=require('node:child_process')
const {io}=require('socket.io-client')
const path=require('node:path')
const event=(s,name,match=()=>true)=>new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(Error('Timed out waiting for '+name)),6000)
  function listener(val){
    if(!match(val))return
    clearTimeout(timeout);s.off(name,listener);resolve(val)
  }
  s.on(name,listener)
})
test('password room, spectator privacy, synchronized turn, reconnect, and host transfer',async t=>{
  const server=spawn(process.execPath,[path.join(__dirname,'../server.js')],{
    env:{...process.env,HOST:'127.0.0.1',PORT:'0',FLICK_DB:':memory:'},windowsHide:true
  })
  const sockets=[]
  t.after(()=>{sockets.forEach(s=>s.disconnect());server.kill()})
  const line=await event(server.stdout,'data')
  const url='http://127.0.0.1:'+String(line).trim().split(' ').at(-1)
  const connect=async token=>{
    const s=io(url,{auth:{token},forceNew:true,reconnection:false,transports:['websocket']})
    sockets.push(s)
    const [key,p]=await Promise.all([event(s,'session'),event(s,'profile')])
    return {s,key,id:p.id,send:(type,data={})=>s.emit('action',{...data,type}),wait:fn=>event(s,'room',fn)}
  }
  const a=await connect(),b=await connect(),c=await connect()
  a.send('create',{mode:'Classic',max:2,password:'example'})
  const {code}=await a.wait(r=>r?.phase==='waiting')
  b.send('join',{code,password:'wrong'})
  assert.match(await event(b.s,'notice'),/password/)
  b.send('join',{code,password:'example'})
  await b.wait(r=>r?.players.length===2)
  c.send('join',{code,password:'example',watch:true})
  await c.wait(r=>r?.watch)
  b.send('ready')
  await a.wait(r=>r?.players[1]?.ready)
  const matches=[a,b,c].map(x=>x.wait(r=>r?.phase==='playing'))
  a.send('start')
  const [ra,rb,rc]=await Promise.all(matches)
  assert.equal(ra.game.hand.length,7)
  assert.equal(rb.game.hand.length,7)
  assert.deepEqual(rc.game.hand,[])
  assert.ok(rb.game.hand.every(k=>!JSON.stringify(ra).includes(k.id)))
  const actor=ra.game.turn===a.id?a:b
  const actions=[a,b,c].map(x=>x.wait(r=>r.game?.seq===1))
  actor.send('draw',{round:ra.game.round,seq:0})
  const [after,other,watch]=await Promise.all(actions)
  assert.equal(after.game.turn,other.game.turn)
  assert.equal(after.game.turn,watch.game.turn)
  assert.equal(watch.game.hand.length,0)
  const transferred=b.wait(r=>r.host===b.id)
  a.s.disconnect()
  await transferred
  const back=io(url,{auth:{token:a.key},forceNew:true,transports:['websocket']})
  sockets.push(back)
  const restored=await event(back,'room')
  assert.equal(restored.code,code)
  assert.deepEqual(restored.game.hand,after.game.hand)
})
