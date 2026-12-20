
'use strict'
const $=s=>document.querySelector(s)
const app=$('#app'),overlay=$('#overlay')
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const I=(name,size=20)=>`<i data-lucide="${name}" width="${size}" height="${size}"></i>`
const button=(action,label,cls='',attrs='')=>`<button type="button" class="${cls}" data-act="${action}" ${attrs}>${label}</button>`
const icon=(action,name,label,cls='')=>button(action,I(name),`icon ${cls}`,`aria-label="${label}" title="${label}"`)
const avatars=(p,cls='')=>`<span class="avatar ${p.frame==='solar'?'solar':''} ${cls}" style="background-position:${p.avatar%3*50}% ${Math.floor(p.avatar/3)*50}%"></span>`
const coin='<span class="coin">★</span>'
const logo=`<span class="logo"><img src="/icon.svg" alt=""><b>FLICK</b></span>`
const rank=p=>['Bronze','Silver','Gold','Platinum','Diamond','Master','Grandmaster'][[500,1000,2000,3500,5000,7000,Infinity].findIndex(n=>p.rp<n)]
const modes=[['Friends','Play with Friends','Create a private room'],['Ranked','Ranked Match','Climb the ranks'],['Chaos','Chaos Mode','Unleash special cards'],['Practice','Practice','Play against bots']]
const rules={series:'Play to 500 points',stack2:'Stack +2 cards',stack4:'Stack +4 cards',jump:'Jump in with identical cards',swap70:'7 swaps hands, 0 rotates hands',force:'Force play after drawing',until:'Draw until playable',multi:'Play identical cards together',penalty:'Missed Flick penalty',challenge:'Challenge +4 cards',teams:'Alternating teams',chaos:'Chaos cards'}
function crazyGamesOrigin(value){
  try{
    const host=new URL(value).hostname
    return host==='crazygames.com'||host.endsWith('.crazygames.com')
  }catch{return false}
}
const crazygames=new URLSearchParams(location.search).get('isCrazyGames')==='true'||
  crazyGamesOrigin(document.referrer)||Array.from(location.ancestorOrigins||[]).some(crazyGamesOrigin)
const tokenKey=crazygames?'flickCrazyGamesToken':'flickToken'
const memoryStorage=new Map()
function readStorage(key){
  try{return localStorage.getItem(key)||memoryStorage.get(key)}catch{return memoryStorage.get(key)}
}
function writeStorage(key,value){
  memoryStorage.set(key,value)
  try{localStorage.setItem(key,value)}catch{}
}
function savedSettings(){
  try{return JSON.parse(readStorage('flickSettings')||'{}')}catch{return {}}
}
const accountButton=()=>crazygames?'':button(me.login?'logout':'account',me.login?'Sign out':'Sign in / Register','sub')
let me,room,page='Play',modal='',noticeTimeout,settings={sound:true,music:false,vibrate:false,light:false,reduced:false,...savedSettings()}
let board=[],scope='Global',shop='All',invite,muted=new Set(),lastChat=0,offset=0,pending={},selectedAvatar=0,admin
const socket=io({auth:{token:readStorage(tokenKey),platform:crazygames?'crazygames':'standalone'}})
const send=(type,data={})=>{if(socket.connected)socket.emit('action',{...data,type});else notify('Reconnecting…')}
const act=(type,data={})=>{const g=room?.game;if(g)send(type,{...data,seq:g.seq,round:g.round})}
function notify(msg){
  $('#notice').textContent=msg;$('#notice').className='show'
  clearTimeout(noticeTimeout);noticeTimeout=setTimeout(()=>$('#notice').className='',3300)
}
function icons(){lucide.createIcons({attrs:{'stroke-width':2.35}})}
function applySettings(){
  document.body.classList.toggle('light',settings.light)
  document.body.classList.toggle('reduced',settings.reduced)
  writeStorage('flickSettings',JSON.stringify(settings))
}
let audio
let platformChatDisabled=crazygames,platformMuted=false
function chatControls(voice=false){
  if(platformChatDisabled)return ''
  return icon('chat','message-circle','Chat')+icon('emoji','smile','Reactions')+
    (voice&&!crazygames?icon('mic',stream?'mic':'mic-off','Voice chat',stream?'on':''):'')
}
function applyPlatformSettings(value){
  platformChatDisabled=value.disableChat
  platformMuted=value.muteAudio
  socket.auth.disableChat=platformChatDisabled
  if(socket.connected)send('chatSettings',{disabled:platformChatDisabled})
  if(platformChatDisabled){
    stopVoice()
    if(room)room.chat=[]
    if(['chat','emoji'].includes(modal))close()
  }
  if(platformMuted)audio?.suspend().catch(()=>{})
  syncVoice()
  if(me)render()
}
const platform=createFlickPlatform({
  enabled:crazygames,onSettings:applyPlatformSettings,
  onError:()=>{console.warn('CrazyGames settings unavailable. Chat remains disabled.')}
})
socket.on('connect',()=>send('chatSettings',{disabled:platformChatDisabled}))
function sound(f=440,d=.11,gain=.045,music=false){
  if(platformMuted)return
  if(!(music?settings.music:settings.sound)||!window.AudioContext)return
  audio??=new AudioContext()
  if(audio.state==='suspended')audio.resume().catch(()=>{})
  const o=audio.createOscillator(),v=audio.createGain(),t=audio.currentTime
  o.type=music?'sine':'triangle';o.frequency.value=f
  v.gain.setValueAtTime(gain,t);v.gain.exponentialRampToValueAtTime(.00001,t+d)
  o.connect(v);v.connect(audio.destination);o.start();o.stop(t+d)
}
let beat=0
setInterval(()=>{if(audio&&settings.music&&!document.hidden)sound([196,294,392,494,247,294,370,440,165,247,330,392,147,220,294,440][beat++%16],1.5,.025,true)},460)
applySettings()
socket.on('session',key=>{socket.auth.token=key;writeStorage(tokenKey,key);$('#offline').hidden=true})
socket.on('switch',key=>{writeStorage(tokenKey,key);location.reload()})
socket.on('signed',()=>{close();notify('Profile saved to your account.')})
socket.on('notice',notify)
socket.on('disconnect',()=>{$('#offline').hidden=false;stopVoice(false)})
socket.on('connect_error',e=>{$('#offline').hidden=false;$('#offline').textContent=e.message==='Suspended'?'Account suspended':'Reconnecting…'})
socket.on('replaced',()=>{$('#offline').textContent='Playing in another tab. Reload to take over.'})
socket.on('profile',p=>{
  me=p
  if(!room)render()
  if(['missions','friends','invite'].includes(modal))open(modal)
})
socket.on('board',rows=>{board=rows;if(page==='Leaderboard')render()})
socket.on('admin',v=>{admin=v;open('admin')})
socket.on('invite',v=>{invite=v;notify(`${v.name} invited you to room ${v.code}`);if(!room){page='Friends';render()}})
socket.on('rooms',list=>{
  if(modal!=='join')return
  $('#public').innerHTML=list.map(t=>`<div class="row"><span>${esc(t.name)} · ${t.mode} ${t.locked?I('lock',15):''}<small>${t.count}/${t.max} seats</small></span>${button('code:'+t.code,t.code,'sub')}</div>`).join('')||'<p>No public rooms are waiting. Create one to host a game.</p>'
  icons()
})
let initial=true
socket.on('room',r=>{
  const prev=room,g=r?.game
  if(r)offset=r.now-Date.now()
  if(r?.phase!==prev?.phase||r?.code!==prev?.code||g?.seq!==prev?.game?.seq&&['choose','target','multi'].includes(modal))close()
  if(!r&&prev){stopVoice(false);page='Play';lastChat=0;invite=null}
  room=r
  platform.gameplay(r?.phase==='playing'&&!r.watch)
  if(initial){
    initial=false
    const code=new URLSearchParams(location.search).get('room')
    if(code&&!room){open('join');$('#code').value=code.slice(0,6);history.replaceState(null,'','/')}
  }
  if(!r||!prev||r.phase!==prev?.phase||g?.round!==prev?.game?.round||g?.seq!==prev?.game?.seq||r.phase!=='playing'||r.players.some((p,i)=>p.online!==prev.players[i]?.online||p.mic!==prev.players[i]?.mic))render()
  if(r){
    const msg=r.chat.at(-1)
    if(!platformChatDisabled&&msg&&msg.at>lastChat){
      lastChat=msg.at
      if(modal==='chat')refreshChat()
      else if(msg.id!==me.id&&!muted.has(msg.id))notify(msg.name+' · '+msg.text)
    }
    if(modal==='invite'&&r.phase!=='waiting')close()
    syncVoice()
  }
  if(g&&g.round!==prev?.game?.round){for(let i=0;i<7;i++)setTimeout(()=>sound(260+i*36),i*70)}
  else if(g&&g.seq!==prev?.game?.seq){
    if(g.winner){[440,554,659,880].forEach((v,i)=>setTimeout(()=>sound(v,.55),i*120))}
    else if(g.turn===me.id&&prev?.game?.turn!==me.id){sound(740,.32);if(settings.vibrate)navigator.vibrate?.(60)}
    else sound(310)
    if(prev?.game?.top.id!==g.top.id){
      $('#discard')?.classList.add('thrown')
      if(symbols[g.top.value]||g.top.value.startsWith('+'))$('.board')?.classList.add('burst')
    }
  }
})
function header(){
  return `<header><div class="wrap bar">${button('page:Play',logo,'brand','aria-label="Flick home"')}
  <nav>${[['Play','gamepad-2'],['Friends','users-round'],['Leaderboard','trophy'],['Shop','shopping-bag']].map(([n,i])=>button('page:'+n,I(i,21)+n+(n==='Friends'&&me.requests.length?'<em></em>':''),page===n?'active':'')).join('')}</nav>
  <div class="account">${button('page:Shop',coin+me.coins.toLocaleString()+'<b>+</b>','wallet','aria-label="Coins and shop"')}${icon('settings','settings','Settings')}
  ${button('profile',avatars(me)+`<span>${esc(me.name)}<small>Level ${1+Math.floor(me.xp/250)}</small></span>${I('chevron-down',16)}`,'identity')}</div></div></header>`
}
function missions(week=false){
  const day=Math.floor(Date.now()/86400000),period=week?Math.floor((day+3)/7):day,goal=week?5:3
  const count=Math.min(goal,me.history.filter(h=>week?h.won&&Math.floor((h.at/86400000+3)/7)===period:Math.floor(h.at/86400000)===day).length)
  return {count,goal,done:me[week?'weekly':'daily']===period}
}
function lobby(){
  const m=missions()
  return `<section class="hero"><div class="heroCopy">
  <div class="tag">${I('zap',16)} CLASSIC MODE</div>
  <h1>QUICK PLAY</h1>
  <div class="meta">${I('users-round',19)} 2–4 Players <b></b>${I('timer',19)} 20s per turn</div>
  <div class="actions">${button('quick:Classic',I('play',22)+'Play Now','primary big play')}${button('join',I('log-in',22)+'Join Room','secondary big')}</div>
  </div></section>
  <div class="sectionTitle"><h2>${I('layout-grid',25)}Game Modes</h2>${button('modes','All modes '+I('chevron-right',18),'link')}</div>
  <div class="modes">${modes.map(([id,name,desc],i)=>button('mode:'+id,`<div class="art"></div><span class="tileText"><strong>${name}</strong><small>${desc}</small></span><b>${I('chevron-right',20)}</b>`,`tile tile${i}`)).join('')}</div>
  <div class="extras">
  ${button('missions',`<span class="medal">${I('gift',26)}</span><span>Daily Missions<small>Play 3 matches</small></span><div class="progress"><b style="width:${100*m.count/3}%"></b></div><small>${m.count}/3</small>${I('chevron-right')}`,'panel')}
  ${button('help',`<span class="medal">${I('book-open',25)}</span><span>How to Play<small>Rules and card guide</small></span>${I('chevron-right')}`,'panel')}
  </div>`
}
function social(){
  const rows=(ids,kind)=>me.people.filter(v=>ids.includes(v.id)).map(q=>`<div class="row">${avatars(q)}<span class="grow">${esc(q.name)}<small>${q.status} · ${rank(q)}</small></span>
  ${kind==='invite'?button('inviteTo:'+q.id,'Invite','sub'):kind==='request'?button('friend:'+q.id,'Accept','sub')+icon('decline:'+q.id,'x','Decline'):kind==='recent'&&!me.friends.includes(q.id)?icon('friend:'+q.id,'user-plus','Add friend'):''}
  ${icon('block:'+q.id,'ban','Block player')}</div>`).join('')||'<p>No players here yet.</p>'
  return `<div class="sectionTitle"><h2>Friends</h2>${button('mode:Friends',I('plus')+'Create Room','sub')}</div>
  ${invite?`<div class="box row">${esc(invite.name)} invited you to play ${button('accept','Join room','primary')}</div>`:''}
  <div class="columns"><div class="box"><h3>Add a friend</h3><p>Your player ID ${button('copyId',me.id+I('copy',15),'link')}</p>
  <form id="addfriend"><input required name="id" maxlength="8" placeholder="Player ID"><button class="primary">Add</button></form>
  <h3>Requests</h3>${rows(me.requests,'request')}<h3>Recently played</h3>${rows(me.recent,'recent')}
  ${me.blocked.map(id=>button('unblock:'+id,'Unblock '+id,'link')).join('')}</div>
  <div class="box"><h3>My friends · ${me.friends.length}</h3>${rows(me.friends,'list')}</div></div>`
}
function tabs(items,active,a){return `<div class="tabs">${items.map(t=>button(a+':'+t,t,t===active?'selected':'')).join('')}</div>`}
function leaderboard(){
  return `<div class="sectionTitle"><h2>Leaderboard</h2>${button('mode:Ranked','Play Ranked','primary')}</div>
  ${tabs(['Global','Monthly','Friends'],scope,'board')}
  <div class="box"><div class="row"><span class="grow">Player</span> ${scope==='Monthly'?'RP earned this month':'Ranking points'}</div>${board.map((p,i)=>`<div class="row"><b>#${i+1}</b>${avatars(p)}<span class="grow">${esc(p.name)} ${p.id===me.id?'· You':''}<small>${rank(p)} · ${p.wins} wins</small></span>${p.points} RP</div>`).join('')||'<p>Finish a match to appear on the board.</p>'}</div>`
}
function storePage(){
  return `<div class="sectionTitle"><h2>Shop</h2>${coin} ${me.coins}</div>${tabs(['All','Inventory'],shop,'shop')}
  <div class="shop">${[['classic','skin',0],['gold','skin',250],['ice','skin',100],['nebula','table',0],['ocean','table',150],['sunset','table',200],['plain','frame',0],['solar','frame',300]].filter(([id])=>shop==='All'||me.owned.includes(id)).map(([id,type,cost])=>`<div class="box product ${id}"><div class="sample">${type==='skin'?card({value:'7',color:'red'}):type==='frame'?avatars({...me,frame:id}):'<div class="tablePreview"></div>'}</div><h3>${id} ${type}</h3>${button('equip:'+id,me[type]===id?'Equipped':me.owned.includes(id)?'Equip':coin+cost,me[type]===id?'sub':'primary',me[type]===id?'disabled':'')}</div>`).join('')}</div>`
}
function render(){
  if(!me)return
  app.innerHTML=room?table():header()+`<main class="wrap">${({'Play':lobby,Friends:social,Leaderboard:leaderboard,Shop:storePage})[page]()}</main>`
  icons();tick()
}


const symbols={bolt:'zap',skip:'ban',reverse:'refresh-cw',wild:'palette',mirror:'flip-horizontal-2',freeze:'snowflake',shield:'shield',bomb:'bomb',swap:'arrow-left-right',steal:'hand',mystery:'circle-help'}
function card(c,can=false,x=0,deal=false){
  const v=c.value,s=symbols[v]?I(symbols[v],40):v
  return `<button type="button" ${c.id&&can?'data-act="card:'+c.id+'"':''} title="${c.color} ${v}" aria-label="${c.color} ${v}" class="card ${c.color} ${can?'valid':''} ${deal?'deal':''}" style="--x:${x}"><span>${s}</span><b>${s}</b><span>${s}</span></button>`
}
let dealt
function table(){
  const r=room,g=r.game,host=me.id===r.host,self=r.players.find(p=>p.id===me.id)
  const top=`<div class="topline">${icon('exit','arrow-left','Leave room')}<b>${r.mode}${r.watch?' · Spectating':''}</b><span class="grow"></span>${r.mode!=='Practice'&&r.mode!=='Ranked'&&r.phase!=='queue'?button('copy',I('link',16)+r.code,'sub'):''}${icon('help','circle-help','Card rules')}${icon('settings','settings','Settings')}</div>`
  if(r.phase==='queue')return `<div class="center"><div class="box queue">${logo}<div class="spinner"></div><h2>Finding players…</h2><p>${r.mode} · ${r.players.length} of ${r.max} ready</p><p>${r.mode==='Ranked'?'Searching for people near your rank.':'Open seats fill with bots in <b data-timer></b>s.'}</p>${button('leave','Cancel','sub')}</div></div>`
  const people=r.players.map((p,i)=>`<div class="row">${avatars(p)}<span class="grow">${esc(p.name)}${p.id===me.id?' (You)':''}<small>${r.rules.teams?'Team '+(i%2+1)+' · ':''}${p.bot?'Computer':p.id===r.host?'Host':p.ready?'Ready':'Waiting'}</small></span>${host&&p.id!==me.id?icon('kick:'+p.id,'x','Remove player'):''}</div>`).join('')
  if(r.phase==='waiting')return `<div class="wrap">${top}<div class="columns"><div class="box"><h2>Room ${r.code}</h2><p>${r.isPublic?'Public':'Private'} · ${r.players.length}/${r.max} seats · ${r.viewers} watching</p>${people}
  <div class="actions">${host?button('bot',I('bot')+'Add bot','sub',r.players.length>=r.max?'disabled':''):''}${button('copy',I('copy')+'Copy link','sub')}${button('invite','Invite','sub')}</div>
  </div><div class="box"><h2>Table rules</h2><p>${r.rules.seconds}s per turn</p>${Object.entries(rules).filter(([k])=>r.rules[k]).map(([,v])=>`<div class="row">${I('check')} ${v}</div>`).join('')}
  <div class="actions">${chatControls()}${host?button('start','Start game','primary big'):self?button('ready',self.ready?'Unready':'Ready','primary big'):''}</div></div></div></div>`
  if(r.phase==='over'||r.phase==='break'){
    const win=g.players.find(p=>p.id===g.winner)
    const reward=r.reward
    return `<div class="center"><div class="box queue results">${avatars({...r.players.find(p=>p.id===win.id),frame:'solar'})}<h1>${reward?.won?'Victory!':esc(win.name)+' wins!'}</h1>
    ${r.phase==='break'?`<p>${esc(g.log.at(-1))}</p><p>Next round in <b data-timer></b>s</p>`:`<p>${reward?`+${reward.coins} ${coin} &nbsp; +${reward.xp} XP ${r.mode==='Ranked'?' · '+reward.rp+' RP':''}`:'Match complete'}</p>`}
    ${[...g.players].sort((a,b)=>a.count-b.count).map(p=>`<div class="row">${esc(p.name)}<small>${p.count} cards${r.rules.series?' · '+(r.players.find(v=>v.id===p.id)?.score||0)+' pts':''}</small></div>`).join('')}
    <div class="actions">${button('leave','Lobby','sub')}${r.phase==='over'&&self?button('again',self.ready?'Waiting…':r.mode==='Ranked'?'Find match':'Rematch','primary',self.ready?'disabled':''):''}</div></div></div>`
  }
  const turn=g.turn===me.id,player=g.players.find(p=>p.id===me.id),n=g.hand.length
  const i=g.players.findIndex(p=>p.id===me.id)
  const others=i<0?g.players:g.players.slice(i+1).concat(g.players.slice(0,i))
  function seat(p){
    const info=r.players.find(v=>v.id===p.id),active=p.id===g.turn
    return `<div class="seat ${active?'current':''}">${p.id!==me.id?`<div class="mini" aria-hidden="true">${Array.from({length:Math.min(7,p.count)},(_,i)=>`<i style="--tilt:${i-(Math.min(7,p.count)-1)/2}"></i>`).join("")}</div>`:""}${avatars(info)}<div><strong>${esc(p.name)} ${info.bot?'· BOT':!info.online?'· Away':info.mic?'· Mic':''}</strong><small>${r.rules.teams?'Team '+(r.players.indexOf(info)%2+1)+' · ':''}${r.rules.series?(info.score||0)+' pts · ':''}${p.count} card${p.count===1?'':'s'} ${p.shield?' 🛡':''}${p.frozen?' ❄':''}${p.mirror?' 🪞':''}</small></div>${active?'<b data-timer></b>':''}</div>`
  }
  const deal=dealt!==g.round;dealt=g.round
  const hint=turn?g.attack?`Draw ${g.attack.count} or respond`:g.drawn?'Play the drawn card'+(r.rules.force?'':' or pass'):g.playable.length?'Your turn':'Draw a card':esc(g.players.find(p=>p.id===g.turn).name)+'’s turn'
  return `<div class="arena ${me.table} ${me.skin}">${top}
  <div class="board ${others.length>4?'crowd':''}"><div class="opponents">${others.map(seat).join('')}</div>
  <div class="field"><div class="direction">${I(g.dir>0?'rotate-cw':'rotate-ccw',26)} <span class="swatch ${g.color}"></span>${g.color}</div>
  <div class="piles">${button('draw',`<span class="back"><img src="/icon.svg" alt="Deck"></span><small>Draw ${g.attack?'+'+g.attack.count:'· '+g.remaining}</small>`,'deck',!turn||g.drawn?'disabled':'')}
  <div id="discard">${card(g.top)}</div></div>
  ${button('log',esc(g.log.at(-1))+I('list',15),'log')}</div>
  <div class="myrow">${player?seat(player):'<b>Watching</b>'}<div class="hint">${hint}</div>
  <div class="controls">${g.missed&&g.missed!==me.id&&player?button('catch','Catch!','primary'):''}
  ${turn&&g.attack?.challenge?button('challenge','Challenge','sub'):''}
  ${turn&&g.drawn&&!r.rules.force?button('pass','Pass','sub'):''}
  ${player?button('call',g.called?'Called!':'FLICK!','call',g.called||!(g.missed===me.id||turn&&(n===2||r.rules.multi&&n>=2))?'disabled':''):''}</div></div>
  ${player?`<div class="handWrap"><div class="hand" style="--n:${Math.max(1,n-1)}">${g.hand.map((c,k)=>card(c,g.playable.includes(c.id),k-(n-1)/2,deal)).join('')}</div></div>`:''}
  </div><div class="bottom">${chatControls(!!self)}<span class="grow"></span>${I('signal',17)} ${r.players.filter(p=>p.online).length} online</div></div>`
}
function tick(){
  if(!room)return
  const end=room.deadline||room.game?.until
  document.querySelectorAll('[data-timer]').forEach(el=>el.textContent=Math.max(0,Math.ceil((end-Date.now()-offset)/1000)))
}
setInterval(tick,200)
const input=(name,label,type='text',attr='')=>`<label>${label}<input name="${name}" type="${type}" ${attr}></label>`
const check=(name,label,on=false,attr='')=>`<label class="check">${label}<input type="checkbox" name="${name}" ${on?'checked':''} ${attr}></label>`
const select=(name,label,options,value)=>`<label>${label}<select name="${name}">${options.map(o=>`<option ${o===value?'selected':''}>${o}</option>`).join('')}</select></label>`
const submit=label=>`<button type="submit" class="primary big">${label}</button>`
let configMode='Classic'
function panel(title,html){overlay.innerHTML=`<div class="veil"><section class="dialog" role="dialog" aria-modal="true" aria-label="${title}"><div class="sectionTitle"><h2>${title}</h2>${icon('close','x','Close')}</div>${html}</section></div>`;icons()}
function close(){overlay.innerHTML='';modal=''}
function open(name){
  if(platformChatDisabled&&['chat','emoji'].includes(name))return
  if(crazygames&&name==='account')return
  modal=name
  const panels={
    join:()=>panel('Join Room',`<form id="join">${input('code','Room code','text','required id="code" maxlength="6" placeholder="6 characters"')}${input('password','Password (if required)','password','maxlength="32"')}${check('watch','Join as a spectator')}${submit('Join Room')}</form><h3>Public rooms</h3><div id="public">Loading…</div>`),
    modes:()=>panel('All modes',[['Classic','Match colors and numbers'],['Friends','Host a private or public table'],['Ranked','Compete against real players'],['Practice','Learn against computer players'],['Chaos','Seven extra card effects'],['Speed','8 seconds to make a move'],['Team','Alternate seats, win together'],['Tournament','Largest hand eliminated each round'],['Custom','Set your own table rules']].map(([k,v])=>button('mode:'+k,`<span>${k}<small>${v}</small></span>`+I('chevron-right'),'row choice')).join('')),
    config:()=>panel(configMode==='Practice'?'Practice':'Create Room',`<form id="config"><div class="pair">${configMode==='Practice'?'':select('mode','Game mode',['Classic','Chaos','Speed','Team','Tournament'],configMode)}${select('max','Players',[2,3,4,5,6,7,8,9,10],4)}${select('seconds','Turn seconds',[5,8,10,15,20,30,45,60],20)}</div>
    ${configMode==='Practice'?'':input('password','Room password (optional)','password','maxlength="32"')+check('public','List as a public room')}
    <details><summary>House rules</summary>${Object.entries(rules).map(([k,v])=>check(k,v,['challenge','penalty'].includes(k)||k==='chaos'&&configMode==='Chaos'||k==='teams'&&configMode==='Team')).join('')}</details>
    <p>Speed uses 8 seconds. Teams use four seats. Tournament uses elimination instead of teams or points.</p>${submit(configMode==='Practice'?'Start Practice':'Create Room')}</form>`),
    exit:()=>panel('Leave the table?',`<p>${room.phase==='playing'?'A bot will take over your seat. You will forfeit match rewards.':'Return to the main lobby.'}</p><div class="actions">${button('close','Stay','sub')}${button('leave','Leave room','primary')}</div>`),
    help:()=>panel('How to Play',`<h3>Empty your hand first</h3><p>Match the center card by color or symbol. Tap a glowing card or drag it up to play. Tap the deck to draw. Only the new card can be played after drawing.</p>
    <h3>First to 500</h3><p>In a points match, the round winner banks the other players’ remaining cards. Numbers score face value, wilds 50, and other actions 20. Teammates share the total from opposing hands.</p><h3>Call Flick!</h3><p>With two cards left, tap Flick! before playing. If you forget, call it before another player catches you or you’ll draw two. The window closes on the next play or draw.</p>
    ${[['bolt','Bolt','Play another turn.'],['reverse','Reverse','Change direction. With two players, play again.'],['skip','Skip','Skip the next player.'],['+2','Draw two','Next player draws two and misses a turn.'],['wild','Wild','Choose a new color.'],['+4','Wild +4','Choose a color and force four draws. If you held the active color, a challenge makes you draw instead. A failed challenge adds two.'],['shield','Shield','Block the next +2 or +4.'],['mirror','Mirror','Reflect a draw attack.'],['swap','Swap','Trade hands with a player.'],['steal','Steal','Take a random card. Empty hands win immediately.'],['bomb','Bomb','Everyone else draws two.'],['freeze','Freeze','A player misses their next regular turn.'],['mystery','Mystery','Randomly trigger Shield, Bomb, Mirror, Bolt, Reverse or Skip.']].map(([v,t,d],i)=>`${i===6?'<h3>Chaos cards</h3>':''}<div class="row guide">${card({value:v,color:i===4||i===5?'wild':['red','blue','green','yellow'][i%4]})}<span>${t}<small>${d}</small></span></div>`).join('')}`),
    settings:()=>panel('Settings',Object.entries({sound:'Sound effects',music:'Background music',vibrate:'Vibration on your turn',light:'Light theme',reduced:'Reduce motion'}).map(([k,v])=>check(k,v,settings[k],'data-setting')).join('')+(!room?`<div class="actions">${button('profile','Edit profile','sub')}${accountButton()}${me.admin?button('admin','Admin','sub'):''}</div>`:'')),
    account:()=>panel('Account',`<p>Register to keep this guest profile, or sign in to load an existing player.</p><form id="account">${input('login','Username','text','required minlength="3" maxlength="24" pattern="[a-zA-Z0-9_]+"')}${input('pass','Password','password','required minlength="8" maxlength="128"')}<div class="actions"><button class="primary" value="register">Register</button><button class="sub" value="login">Sign in</button></div></form>`),
    profile:()=>panel('Player Profile',`<form id="edit"><div class="avatars">${Array.from({length:9},(_,i)=>button('avatar:'+i,avatars({avatar:i}),i===selectedAvatar?'selected':'',`aria-label="Avatar ${i+1}"`)).join('')}</div>${input('name','Display name','text',`required maxlength="16" value="${esc(me.name)}"`)}${submit('Save profile')}</form>
      <p>${me.login?esc(me.login):'Guest'} · ${me.id} · ${rank(me)} · ${me.rp} RP</p><div class="row">${me.games} games · ${me.wins} wins · ${me.xp} XP · ${me.streak} streak</div>
      <h3>Achievements</h3>${[['First victory',me.wins],['Hot streak',me.best>=3],['Regular',me.games>=10]].map(([t,v])=>`<div class="row">${t}${I(v?'award':'lock')}</div>`).join('')}
      <h3>Recent results</h3>${me.history.slice(0,10).map(h=>`<div class="row">${h.mode} · ${new Date(h.at).toLocaleDateString()} <b>${h.won?'Won':'Lost'}</b></div>`).join('')||'<p>Play a match to see your results.</p>'}
      ${accountButton()}`),
    missions:()=>panel('Missions',[false,true].map(w=>{const m=missions(w);return `<h3>${w?'Weekly · Win 5 matches':'Daily · Play 3 matches'}</h3><div class="row"><span>${m.count} / ${m.goal}</span>${button('claim:'+Number(w),m.done?'Claimed':`Claim ${coin}${w?150:50}`,'primary',m.done||m.count<m.goal?'disabled':'')}</div>`}).join('')),
    invite:()=>panel('Invite friends',me.people.filter(p=>me.friends.includes(p.id)).map(p=>`<div class="row">${esc(p.name)}${button('inviteTo:'+p.id,'Invite','sub')}</div>`).join('')||button('copy','Copy room link','primary')),
    log:()=>panel('Table activity',room.game.log.map(t=>`<div class="row">${esc(t)}</div>`).join('')),
    chat:()=>panel('Table chat',`<div id="messages"></div><form id="speak"><input required name="message" autocomplete="off" maxlength="160" placeholder="Message the table"><button class="primary">Send</button></form>${room.players.filter(p=>!p.bot&&p.id!==me.id).map(p=>`<div class="row">${esc(p.name)}${button('mute:'+p.id,muted.has(p.id)?'Unmute':'Mute','link')}${button('report:'+p.id,'Report','link')}${button('block:'+p.id,'Block','link')}</div>`).join('')}`),
    emoji:()=>panel('Reactions',`<div class="actions">${['🔥','😎','😂','🤯','😍','👏','Nice move!','Good game!','Oops!'].map(v=>button('say:'+v,v,'sub')).join('')}</div>`),
    choose:()=>panel('Choose a color',`<div class="colors">${['red','blue','green','yellow'].map(c=>button('color:'+c,c,c)).join('')}</div>`),
    multi:()=>panel('Play matching cards',`<div class="actions">${button('amount:one','Just one','sub')}${button('amount:all','Play all identical','primary')}</div>`),
    target:()=>panel('Choose a player',room.game.players.filter(p=>p.id!==me.id).map(p=>button('target:'+p.id,esc(p.name)+' · '+p.count+' cards','row choice')).join('')),
    admin:()=>panel('Admin',`<p>${admin.online} online · ${admin.rooms} rooms</p><h3>Reports</h3>`+admin.reports.map(v=>`<div class="row">${esc(v.subject)} · ${esc(v.reason)} ${button('ban:'+v.subject,'Toggle suspension','sub')}</div>`).join('')+'<h3>Recent plays</h3>'+admin.events.map(v=>`<p>${esc(v.room)} · ${esc(JSON.parse(v.message).event)}</p>`).join(''))
  }
  panels[name]()
  if(name==='join')send('rooms')
  if(name==='chat')refreshChat()
}
function refreshChat(){
  if(platformChatDisabled)return
  const messages=$('#messages')
  messages.innerHTML=room.chat.filter(m=>!muted.has(m.id)).map(m=>`<p><b>${esc(m.name)}</b> ${esc(m.text)}</p>`).join('')||'<p>Say hello to the table.</p>'
  messages.scrollTop=messages.scrollHeight
}


function chooseCard(){
  const g=room.game,c=g.hand.find(v=>v.id===pending.card)
  if(!c)return
  if(room.rules.multi&&!g.drawn&&pending.all===undefined&&g.hand.some(o=>o!==c&&o.color===c.color&&o.value===c.value))return open('multi')
  if(c.color==='wild'&&!pending.color)return open('choose')
  if((['swap','steal','freeze'].includes(c.value)||c.value==='7'&&room.rules.swap70)&&!pending.target)return open('target')
  close();act('play',pending)
}
function copy(v){if(navigator.clipboard)navigator.clipboard.writeText(v).then(()=>notify('Copied!'),()=>notify(v));else notify(v)}
function showBoard(){send('board',{friends:scope==='Friends',season:scope==='Monthly'})}
function mode(k){
  if(['Friends','Custom','Practice'].includes(k)){configMode=k==='Practice'?k:'Classic';open('config')}
  else send('create',{mode:k,queue:true})
}
function action(str,el){
  const [k,v]=str.split(':')
  if(platformChatDisabled&&['chat','emoji','say','mic'].includes(k))return
  switch(k){
    case 'close':return close()
    case 'page':page=v;if(v==='Leaderboard')showBoard();render();return
    case 'mode':case 'quick':return mode(v)
    case 'board':scope=v;showBoard();return
    case 'shop':shop=v;render();return
    case 'equip':send(k,{item:v});return
    case 'claim':send(k,{week:v==='1'});return
    case 'copyId':copy(me.id);return
    case 'copy':copy(location.origin+'/?room='+room.code);return
    case 'profile':selectedAvatar=me.avatar;open(k);return
    case 'avatar':selectedAvatar=Number(v);$('.avatars .selected')?.classList.remove('selected');el.classList.add('selected');return
    case 'accept':open('join');$('#code').value=invite.code;invite=null;render();return
    case 'code':$('#code').value=v;$('#code').focus();return
    case 'friend':case 'block':case 'unblock':case 'decline':case 'inviteTo':case 'report':
      if(k==='report'){
        const reason=prompt('What happened?')
        if(reason)send('social',{kind:k,id:v,reason})
      }else send('social',{kind:k==='inviteTo'?'invite':k,id:v})
      if(k==='block'){muted.add(v);close();syncVoice()}
      return
    case 'mute':muted.has(v)?muted.delete(v):muted.add(v);syncVoice();open('chat');return
    case 'kick':send(k,{id:v});return
    case 'again':case 'ready':case 'start':case 'bot':case 'leave':case 'logout':case 'admin':send(k);return
    case 'ban':send('admin',{ban:v});return
    case 'draw':case 'pass':case 'challenge':case 'catch':case 'call':act(k);return
    case 'card':pending={card:v};chooseCard();return
    case 'target':case 'color':case 'amount':
      if(k==='amount')pending.all=v==='all'
      else pending[k]=v
      chooseCard();return
    case 'say':send('chat',{message:v});close();return
    case 'mic':toggleVoice();return
    default:open(k)
  }
}
let drag,avoid=0
document.addEventListener('pointerdown',e=>{
  const el=e.target.closest('.hand .valid')
  if(!el)return
  el.setPointerCapture(e.pointerId)
  drag={el,x:e.clientX,y:e.clientY}
})
document.addEventListener('pointermove',e=>{
  if(!drag)return
  const {el,x,y}=drag
  if(Math.abs(e.clientY-y)>8){
    el.style.transform=`translate(${e.clientX-x}px,${e.clientY-y}px) rotate(6deg)`
    el.style.zIndex=99
  }
})
function drop(e){
  if(!drag)return
  const {el,y}=drag;drag=null
  el.style.transform='';el.style.zIndex=''
  if(e.type==='pointerup'&&e.clientY<y-48){
    avoid=Date.now()+250;action(el.dataset.act,el)
  }
}
document.addEventListener('pointerup',drop);document.addEventListener('pointercancel',drop)
document.addEventListener('click',e=>{
  if(Date.now()<avoid)return
  if(e.target.classList.contains('veil'))return close()
  const el=e.target.closest('[data-act]')
  if(el&&!el.disabled){sound(520,.075);action(el.dataset.act,el)}
})
document.addEventListener('keydown',e=>{if(e.key==='Escape')close()})
document.addEventListener('change',e=>{
  const t=e.target
  if(t.hasAttribute('data-setting')){settings[t.name]=t.checked;applySettings();if(t.checked)sound(670)}
})
document.addEventListener('submit',e=>{
  e.preventDefault()
  const form=e.target,f=Object.fromEntries(new FormData(form))
  switch(form.id){
    case 'edit':send('edit',{...f,avatar:selectedAvatar});close();break
    case 'account':send('account',{...f,register:e.submitter.value==='register'});break
    case 'join':send('join',f);break
    case 'speak':if(!platformChatDisabled)send('chat',f);form.reset();break
    case 'addfriend':send('social',{kind:'friend',...f});form.reset();break
    case 'config':if(f.teams&&+f.max%2&&f.mode!=='Tournament'&&f.mode!=='Team')return notify('Pick an even number of players for teams.');send('create',{mode:f.mode||configMode,max:+f.max,public:!!f.public,password:f.password,rules:{...Object.fromEntries(Object.keys(rules).map(k=>[k,!!f[k]])),seconds:+f.seconds}});break
  }
})
let stream
const peers=new Map()
async function toggleVoice(){
  if(platformChatDisabled||crazygames)return
  if(stream){stopVoice();render();return}
  const current=room?.code
  try{
    stream=await navigator.mediaDevices.getUserMedia({audio:true})
    if(current!==room?.code||platformChatDisabled){stopVoice(false);return}
    send('mic',{on:true});render();syncVoice()
  }catch{notify('Microphone unavailable. Voice needs permission on localhost or HTTPS.')}
}
function stopVoice(tell=true){
  stream?.getTracks().forEach(t=>t.stop());stream=null
  if(tell)send('mic',{on:false})
  peers.forEach(v=>v.pc.close());peers.clear()
}
function peer(id){
  if(peers.has(id))return peers.get(id)
  const pc=new RTCPeerConnection(),audio=new Audio()
  const connection={pc,audio,ice:[]}
  peers.set(id,connection)
  stream.getTracks().forEach(t=>pc.addTrack(t,stream))
  pc.onicecandidate=e=>{if(e.candidate)send('rtc',{to:id,data:{ice:e.candidate}})}
  pc.ontrack=e=>{audio.srcObject=e.streams[0];audio.play().catch(()=>notify('Enable audio playback for voice.'))}
  if(me.id<id)pc.onnegotiationneeded=async()=>{
    try{await pc.setLocalDescription();send('rtc',{to:id,data:{desc:pc.localDescription}})}catch{}
  }
  return connection
}
function syncVoice(){
  if(platformChatDisabled){if(stream)stopVoice();return}
  if(!stream||!room)return
  for(const [id,v] of peers)if(!room.players.some(p=>p.id===id&&p.mic&&p.online)){v.pc.close();peers.delete(id)}
  for(const p of room.players)if(p.id!==me.id&&p.mic&&p.online)peer(p.id).audio.muted=platformMuted||muted.has(p.id)||me.blocked.includes(p.id)
}
socket.on('rtc',async({from,data})=>{
  if(platformChatDisabled||!stream||!room?.players.some(p=>p.id===from&&p.mic))return
  const {pc,ice}=peer(from)
  try{
    if(data.desc){
      await pc.setRemoteDescription(data.desc)
      for(const c of ice.splice(0))await pc.addIceCandidate(c)
      if(data.desc.type==='offer'){await pc.setLocalDescription();send('rtc',{to:from,data:{desc:pc.localDescription}})}
    }else if(pc.remoteDescription)await pc.addIceCandidate(data.ice)
    else ice.push(data.ice)
  }catch{notify('Could not establish voice connection.')}
})

// The official SDK is loaded only for the CrazyGames version.
platform.start(()=>new Promise((resolve,reject)=>{
  const script=document.createElement('script')
  script.src='https://sdk.crazygames.com/crazygames-sdk-v3.js'
  script.onload=()=>window.CrazyGames?.SDK?resolve(window.CrazyGames.SDK):reject(Error('SDK unavailable'))
  script.onerror=()=>reject(Error('SDK failed to load'))
  document.head.appendChild(script)
}))

