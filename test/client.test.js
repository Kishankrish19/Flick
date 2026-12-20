const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const createFlickPlatform=require('../public/platform')
function client(crazygames=true){
  const handlers={},sent=[],elements=new Map(),scripts=[]
  let change
  const sdk={init:async()=>{},game:{settings:{disableChat:true},addSettingsChangeListener:fn=>{change=fn},
    gameplayStart(){},gameplayStop(){}}}
  const socket={connected:true,auth:{},on:(name,fn)=>{handlers[name]=fn},emit:(...args)=>sent.push(args)}
  function element(key){
    if(!elements.has(key))elements.set(key,{innerHTML:'',textContent:'',className:'',hidden:true,classList:{toggle(){},add(){}},scrollHeight:0})
    return elements.get(key)
  }
  const context=vm.createContext({
    console,URL,URLSearchParams,Map,Set,Promise,createFlickPlatform,
    setTimeout,clearTimeout,setInterval:()=>0,
    location:{search:crazygames?'?isCrazyGames=true':'',ancestorOrigins:[]},
    localStorage:{getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}},
    document:{referrer:'',querySelector:element,querySelectorAll:()=>[],addEventListener(){},
      body:{classList:{toggle(){}}},createElement:()=>({}),
      head:{appendChild:script=>{scripts.push(script.src);queueMicrotask(()=>script.onload())}}},
    window:{CrazyGames:{SDK:sdk},addEventListener(){}},
    navigator:{},lucide:{createIcons(){}},io:()=>socket
  })
  vm.runInContext(fs.readFileSync(require.resolve('../public/app.js'),'utf8'),context)
  vm.runInContext('render=()=>{}',context)
  return {context,handlers,sent,scripts,element,change:value=>change(value)}
}
const flush=()=>new Promise(resolve=>setImmediate(resolve))
test('client loads SDK only in CrazyGames mode and uses its settings to gate controls and send actions',async()=>{
  const c=client()
  await flush()
  assert.deepEqual(c.scripts,['https://sdk.crazygames.com/crazygames-sdk-v3.js'])
  assert.equal(vm.runInContext('chatControls(true)',c.context),'')
  vm.runInContext("action('say:🔥')",c.context)
  assert.ok(!c.sent.some(([,a])=>a?.type==='chat'))
  c.change({disableChat:false,muteAudio:false})
  assert.match(vm.runInContext('chatControls(true)',c.context),/aria-label="Chat"/)
  assert.doesNotMatch(vm.runInContext('chatControls(true)',c.context),/Voice chat/)
  vm.runInContext("open('emoji')",c.context)
  assert.match(c.element('#overlay').innerHTML,/Reactions/)
  c.change({disableChat:true,muteAudio:true})
  assert.equal(c.element('#overlay').innerHTML,'')
  assert.equal(vm.runInContext('platformMuted',c.context),true)
  const preference=c.sent.filter(([,a])=>a?.type==='chatSettings').at(-1)[1]
  assert.equal(preference.disabled,true)
  c.handlers.connect()
  assert.equal(c.sent.at(-1)[1].disabled,true)
  const standalone=client(false)
  await flush()
  assert.deepEqual(standalone.scripts,[])
  assert.match(vm.runInContext('chatControls(true)',standalone.context),/Voice chat/)
})
test('disabled chat suppresses incoming messages and stale dialog access',async()=>{
  const c=client()
  await flush()
  vm.runInContext("me={id:'me'}",c.context)
  c.handlers.room({phase:'waiting',code:'ROOM',players:[],chat:[{id:'other',at:1,name:'Other',text:'Hello'}],now:Date.now()})
  assert.equal(c.element('#notice').textContent,'')
  vm.runInContext("open('chat');open('emoji')",c.context)
  assert.equal(c.element('#overlay').innerHTML,'')
})
