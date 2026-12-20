(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory()
  else root.createFlickPlatform=factory()
})(typeof globalThis==='object'?globalThis:this,function(){
  return function createPlatform({enabled,onSettings,onError,timeoutMs=7000}){
    let sdk,playing=false,reported=false,disposed=false,listener
    let state={disableChat:enabled,muteAudio:false}
    function apply(settings){
      state={disableChat:settings.disableChat!==false,muteAudio:settings.muteAudio===true}
      onSettings({...state})
    }
    function report(){
      if(!sdk||playing===reported||disposed)return
      try{
        sdk.game[playing?'gameplayStart':'gameplayStop']()
        reported=playing
      }catch(error){onError(error)}
    }
    return {
      get settings(){return {...state}},
      async start(load){
        if(!enabled||disposed)return
        let timer
        try{
          sdk=await Promise.race([
            Promise.resolve().then(load).then(async value=>{await value.init();return value}),
            new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('SDK initialization timed out')),timeoutMs)})
          ])
          if(disposed)return
          listener=settings=>{if(!disposed)apply(settings)}
          sdk.game.addSettingsChangeListener(listener)
          // disableChat is normally false when the SDK has no restriction.
          apply({disableChat:false,...sdk.game.settings})
          report()
        }catch(error){
          sdk=undefined
          if(!disposed){apply({disableChat:true});onError(error)}
        }finally{clearTimeout(timer)}
      },
      gameplay(value){playing=!!value;report()},
      dispose(){
        if(sdk&&listener)sdk.game.removeSettingsChangeListener(listener)
        disposed=true
      }
    }
  }
})
