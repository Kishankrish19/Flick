const {test}=require('node:test')
const assert=require('node:assert/strict')
const createPlatform=require('../public/platform')
function mock(settings){
  const calls=[]
  let listener
  return {calls,change:value=>listener(value),init:async()=>{},
    game:{settings,addSettingsChangeListener:fn=>{listener=fn},removeSettingsChangeListener:fn=>{assert.equal(fn,listener);listener=undefined},
      gameplayStart:()=>calls.push('start'),gameplayStop:()=>calls.push('stop')}}
}
test('reads initial settings, handles runtime changes, and reports real gameplay transitions',async()=>{
  const sdk=mock({disableChat:true,muteAudio:true}),states=[]
  const p=createPlatform({enabled:true,onSettings:s=>states.push(s),onError:e=>{throw e}})
  assert.equal(p.settings.disableChat,true)
  p.gameplay(true)
  await p.start(()=>sdk)
  assert.deepEqual(states[0],{disableChat:true,muteAudio:true})
  assert.deepEqual(sdk.calls,['start'])
  sdk.change({disableChat:false,muteAudio:false})
  assert.equal(p.settings.disableChat,false)
  p.gameplay(true);p.gameplay(false);p.gameplay(false)
  assert.deepEqual(sdk.calls,['start','stop'])
  p.dispose()
})
test('SDK errors and timeouts keep chat disabled while standalone never loads the SDK',async()=>{
  for(const load of [()=>Promise.reject(Error('blocked')),()=>new Promise(()=>{})]){
    let error
    const p=createPlatform({enabled:true,onSettings:()=>{},onError:e=>{error=e},timeoutMs:10})
    await p.start(load)
    assert.equal(p.settings.disableChat,true)
    assert.ok(error)
  }
  const p=createPlatform({enabled:false,onSettings:()=>{},onError:()=>{}})
  await p.start(()=>{throw Error('Standalone must not load remote software')})
  assert.equal(p.settings.disableChat,false)
})
