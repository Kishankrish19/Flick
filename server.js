const http=require('node:http')
const fs=require('node:fs')
const {randomBytes,randomInt,createHash,scrypt,timingSafeEqual}=require('node:crypto')
const {DatabaseSync}=require('node:sqlite')
const {Server}=require('socket.io')
const game=require('./engine')
const {hasProfanity}=require('./moderation')
const db=new DatabaseSync(process.env.FLICK_DB||__dirname+'/flick.sqlite')
db.exec(`CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY, token TEXT UNIQUE, login TEXT UNIQUE, pass TEXT, data TEXT);
CREATE TABLE IF NOT EXISTS events(room TEXT, at INTEGER, message TEXT);
CREATE TABLE IF NOT EXISTS reports(at INTEGER, reporter TEXT, subject TEXT, reason TEXT)`)
const files={
  '/platform.js':'public/platform.js',
  '/privacy':'public/privacy.html',
  '/':'public/index.html','/app.js':'public/app.js','/style.css':'public/style.css','/icon.svg':'public/icon.svg',
  '/icons.js':'node_modules/lucide/dist/umd/lucide.min.js',
  '/outfit.woff2':'node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2',
  '/archivo.woff2':'node_modules/@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff2'
}
for(const art of ['cosmos','avatars','modes'])files['/art/'+art+'.png']='public/art/'+art+'.png'
const server=http.createServer((req,res)=>{
  const path=req.url.split('?')[0]
  if(!Object.hasOwn(files,path))return res.writeHead(404).end()
  const file=files[path],ext=file.split('.').pop()
  res.setHeader('Content-Type',({png:'image/png',woff2:'font/woff2',svg:'image/svg+xml',html:'text/html',js:'text/javascript',css:'text/css'})[ext])
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' https://sdk.crazygames.com; connect-src 'self' https://*.crazygames.com wss://*.crazygames.com; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'self' https://crazygames.com https://*.crazygames.com capacitor://*.crazygames.com; base-uri 'none'")
  if(['png','woff2','svg'].includes(ext))res.setHeader('Cache-Control','public, max-age=86400')
  fs.createReadStream(__dirname+'/'+file).on('error',()=>res.writeHead(404).end()).pipe(res)
})
const io=new Server(server,{maxHttpBufferSize:16384,allowRequest:(req,cb)=>{
  try{cb(null,!req.headers.origin||new URL(req.headers.origin).host===req.headers.host)}catch{cb(null,false)}
}})
const rooms=new Map(),online=new Map(),profiles=new Map(),locations=new Map(),away=new Map()
const token=()=>randomBytes(32).toString('hex')
const hash=v=>createHash('sha256').update(v).digest('hex')
const text=(v,n=24)=>typeof v==='string'?v.trim().slice(0,n):''
const newId=()=>randomBytes(4).toString('hex').toUpperCase()
const price={nebula:0,ocean:150,sunset:200,classic:0,ice:100,gold:250,plain:0,solar:300}
const catalog={skin:['classic','ice','gold'],table:['nebula','ocean','sunset'],frame:['plain','solar']}
function save(p){db.prepare('UPDATE profiles SET data=? WHERE id=?').run(JSON.stringify(p),p.id)}
function person(id){
  if(!profiles.has(id)){
    const row=db.prepare('SELECT data FROM profiles WHERE id=?').get(id)
    if(row)profiles.set(id,JSON.parse(row.data))
  }
  return profiles.get(id)
}
function guest(){
  let id
  do{id=newId()}while(person(id))
  const key=token()
  const p={id,name:'Guest'+randomInt(1000,10000),avatar:0,rp:0,coins:250,xp:0,wins:0,games:0,streak:0,best:0,skin:'classic',table:'nebula',frame:'plain',owned:['classic','nebula','plain'],history:[],friends:[],requests:[],blocked:[],recent:[]}
  db.prepare('INSERT INTO profiles (id,token,data) VALUES (?,?,?)').run(id,hash(key),JSON.stringify(p))
  profiles.set(id,p)
  return {p,key}
}
function brief(p){
  return {id:p.id,name:p.name,avatar:p.avatar,rp:p.rp,xp:p.xp,wins:p.wins,games:p.games,frame:p.frame,status:!online.has(p.id)?'Offline':locations.has(p.id)?'At table':'Online'}
}
function sync(id){
  const s=online.get(id)
  if(!s)return
  const p=person(id),people=[...new Set([...p.friends,...p.requests,...p.recent])].map(person).filter(Boolean).map(brief)
  s.emit('profile',{...p,people,admin:!!process.env.FLICK_ADMIN&&id===process.env.FLICK_ADMIN})
}
function presence(id){person(id).friends.forEach(sync)}
function err(s,msg){s?.emit('notice',msg)}
function update(r){
  const {code,mode,host,rules,max,phase,players,viewers,deadline,out,isPublic}=r
  const shared={code,mode,host,rules,max,phase,players:players.map(p=>({...p,online:!p.bot&&online.has(p.id)})),viewers:viewers.length,deadline,out,isPublic,now:Date.now(),locked:!!r.password}
  for(const id of [...players.map(p=>p.id),...viewers]){
    const s=online.get(id)
    if(locations.get(id)!==r||!s)continue
    s.emit('room',{...shared,watch:viewers.includes(id),game:r.g&&game.view(r.g,id),reward:r.rewards?.[id],chat:s.data.disableChat?[]:r.chat.filter(m=>!person(id).blocked.includes(m.id))})
  }
}
function attach(r,p,watch=false){
  if(watch)r.viewers.push(p.id)
  else r.players.push({...brief(p),ready:r.host===p.id||r.phase==='queue'})
  locations.set(p.id,r)
  presence(p.id)
  update(r)
}
function leave(id){
  const r=locations.get(id)
  if(!r)return
  locations.delete(id)
  online.get(id)?.emit('room',null)
  presence(id)
  r.viewers=r.viewers.filter(v=>v!==id)
  const seat=r.players.find(p=>p.id===id)
  if(seat){
    if(['playing','break'].includes(r.phase)){
      if(r.mode==='Ranked'){
        const p=person(id),loss=Math.min(15,p.rp)
        p.rp-=loss;p.streak=0;p.games++
        p.history.unshift({mode:r.mode,won:false,at:Date.now(),rp:-loss})
        p.history=p.history.slice(0,100)
        save(p);sync(id)
      }
      seat.mic=false
      seat.left=true
      seat.bot=true
    }else r.players.splice(r.players.indexOf(seat),1)
  }
  if(r.host===id)r.host=r.players.find(p=>!p.bot)?.id
  if(!r.players.some(p=>!p.bot)){
    for(const v of r.viewers){locations.delete(v);online.get(v)?.emit('room',null)}
    rooms.delete(r.code)
    return
  }
  update(r)
}
function addBot(r){
  const n=[1,2,3,4,5,6,7,8,0].find(a=>!r.players.some(p=>p.bot&&p.avatar===a))??1
  r.players.push({id:'bot'+newId(),name:['Ember','Bamboo','Luna','Pip','Maple','Jinx','Ace','Sunny','Frost'][n],avatar:n,bot:true,ready:true})
}
function begin(r){
  r.phase='playing'
  r.deadline=null
  r.g=game.create(r.players.filter(p=>!r.out.includes(p.id)),r.rules)
  r.players.forEach(p=>p.ready=!!p.bot)
  update(r)
}
function make(p,a){
  const mode=['Practice','Classic','Ranked','Chaos','Speed','Tournament','Team'].includes(a.mode)?a.mode:'Classic'
  const queue=!!a.queue&&mode!=='Practice'
  const max=queue||mode==='Team'?4:Number.isInteger(a.max)&&a.max>=2&&a.max<=10?a.max:4
  const rules={...game.defaults}
  if(!queue&&mode!=='Ranked'){
    for(const k of Object.keys(rules))if(typeof a.rules?.[k]==='boolean'&&k!=='seconds')rules[k]=a.rules[k]
    if([5,8,10,15,20,30,45,60].includes(a.rules?.seconds))rules.seconds=a.rules.seconds
  }
  if(mode==='Speed')rules.seconds=8
  if(mode==='Chaos')rules.chaos=true
  if(mode==='Team')rules.teams=true
  if(mode==='Tournament'){rules.teams=false;rules.series=false}
  if(mode==='Practice'&&max%2)rules.teams=false
  if(mode==='Ranked'||queue){
    const room=[...rooms.values()].find(r=>r.phase==='queue'&&mode===r.mode&&r.players.length<max&&(mode!=='Ranked'||Math.abs(p.rp-r.players[0].rp)<500)&&r.players.every(s=>!person(s.id).blocked.includes(p.id)&&!p.blocked.includes(s.id)))
    if(room){attach(room,p);if(room.players.length===max)begin(room);return}
  }
  let code
  do{code=newId().slice(0,6)}while(rooms.has(code))
  const quick=queue||mode==='Ranked'
  const r={code,mode,max,rules,host:p.id,phase:quick?'queue':'waiting',players:[],viewers:[],out:[],chat:[],isPublic:!quick&&!!a.public,password:!quick&&a.password?hash(text(a.password,32)):null,deadline:quick?Date.now()+(mode==='Ranked'?12000:3500):null}
  rooms.set(code,r)
  attach(r,p)
  if(mode==='Practice'){while(r.players.length<max)addBot(r);begin(r)}
}
function finish(r){
  const g=r.g
  const win=g.seats.findIndex(p=>p.id===g.winner)
  if(r.rules.series){
    const awarded=g.seats.reduce((sum,p,i)=>sum+(r.rules.teams&&i%2===win%2?0:game.points(p.hand)),0)
    for(const [i,p] of r.players.entries()){
      if(i===win||r.rules.teams&&i%2===win%2)p.score=(p.score||0)+awarded
    }
    if(r.players[win].score<500){
      g.log.push('+'+awarded+' points · First to 500 wins')
      r.phase='break'
      r.deadline=Date.now()+6500
      return
    }
  }
  if(r.mode==='Tournament'&&g.seats.length>2){
    const last=g.seats.slice().sort((a,b)=>b.hand.length-a.hand.length)[0]
    r.out.push(last.id)
    g.log.push(last.name+' eliminated.')
    r.phase='break'
    r.deadline=Date.now()+5500
    return
  }
  r.phase='over'
  r.rewards={}
  for(const [i,seat] of r.players.entries()){
    if(seat.bot)continue
    const p=person(seat.id),won=g.winner===p.id||(r.rules.teams&&i%2===win%2)
    const coins=won?40:10,xp=won?80:25,rp=r.mode==='Ranked'?(won?60:-Math.min(p.rp,15)):0
    p.coins+=coins;p.xp+=xp;p.rp+=rp;p.games++
    if(won)p.wins++
    p.streak=won?p.streak+1:0;p.best=Math.max(p.best,p.streak)
    const now=Date.now()
    p.history.unshift({mode:r.mode,won,at:now,rp})
    p.history=p.history.slice(0,100)
    p.recent=[...new Set([...r.players.filter(s=>!s.bot&&s!==seat).map(s=>s.id),...p.recent])].slice(0,15)
    p.season=new Date(now).toISOString().slice(0,7)===p.month?(p.season||0)+Math.max(0,rp):Math.max(0,rp)
    p.month=new Date(now).toISOString().slice(0,7)
    r.rewards[p.id]={coins,xp,rp,won}
    save(p);sync(p.id)
  }
}
function changed(r){
  const g=r.g
  db.prepare('INSERT INTO events VALUES (?,?,?)').run(r.code,Date.now(),JSON.stringify({round:g.round,seq:g.seq,event:g.log.at(-1)}))
  if(g.winner)finish(r)
  update(r)
}
function tick(){
  const now=Date.now()
  for(const [id,at] of away)if(now-at>90000){away.delete(id);leave(id)}
  for(const r of rooms.values()){
    if(!online.has(r.host)){
      const next=r.players.find(s=>online.has(s.id)&&!s.bot)
      if(next){r.host=next.id;update(r)}
    }
    if(r.phase==='queue'&&now>=r.deadline){
      if(r.mode==='Ranked'&&r.players.length<2){
        r.deadline=now+12000;update(r);continue
      }
      if(r.mode!=='Ranked')while(r.players.length<r.max)addBot(r)
      begin(r)
    }
    if(r.phase==='break'&&now>=r.deadline)begin(r)
    if(r.phase!=='playing')continue
    const g=r.g,id=g.seats[g.turn].id
    const bot=locations.get(id)!==r||(!online.has(id)&&now-away.get(id)>4000)
    if((bot&&now>=g.botAt)||now>=g.until){
      if(game.auto(g,!bot))changed(r)
    }
  }
}
setInterval(tick,200)

const addressLimits=new Map()
setInterval(()=>addressLimits.clear(),60000)
io.use((s,next)=>{
  const ip=s.handshake.address
  const n=(addressLimits.get(ip)||0)+1
  addressLimits.set(ip,n)
  if(n>180)return next(Error('Try again in a minute'))
  const key=text(s.handshake.auth?.token,64)
  const row=key&&db.prepare('SELECT id FROM profiles WHERE token=?').get(hash(key))
  const crazygames=s.handshake.auth?.platform==='crazygames'
  const user=row&&!(crazygames&&person(row.id).login)?{p:person(row.id),key}:guest()
  if(user.p.banned)return next(Error('Suspended'))
  s.data={...user,crazygames,disableChat:crazygames||s.handshake.auth?.disableChat===true}
  next()
})
io.on('connection',s=>{
  const {p,key}=s.data,id=p.id
  const old=online.get(id)
  if(old){old.emit('replaced');old.disconnect()}
  online.set(id,s)
  away.delete(id)
  s.emit('session',key)
  sync(id);presence(id)
  if(locations.has(id))update(locations.get(id))
  else s.emit('room',null)
  s.on('disconnect',()=>{
    if(online.get(id)!==s)return
    online.delete(id);away.set(id,Date.now());presence(id)
    const seat=locations.get(id)?.players.find(v=>v.id===id)
    if(seat)seat.mic=false
    if(locations.has(id))update(locations.get(id))
  })
  let budget=60,last=Date.now(),authAt=0,chatAt=0
  s.on('action',a=>{
    budget=Math.min(60,budget+(Date.now()-last)/80)-1;last=Date.now()
    if(budget<0||!a||typeof a!=='object'||online.get(id)!==s)return
    const r=locations.get(id),host=r?.host===id,seat=r?.players.find(m=>m.id===id)
    const no=msg=>err(s,msg)
    switch(a.type){
      case 'chatSettings':
        s.data.disableChat=a.disabled!==false
        if(s.data.disableChat&&seat)seat.mic=false
        s.emit('chatSettings',{disabled:s.data.disableChat})
        if(r)update(r)
        break
      case 'account':{
        if(s.data.crazygames)return no('Guest play is enabled on CrazyGames.')
        if(r||Date.now()-authAt<2000)return no('Wait a moment and try again.')
        authAt=Date.now()
        const login=text(a.login,24).toLowerCase(),pass=text(a.pass,128)
        if(!/^[a-z0-9_]{3,24}$/.test(login)||pass.length<8)return no('Use a 3–24 character username and 8+ character password.')
        const row=db.prepare('SELECT * FROM profiles WHERE login=?').get(login)
        if(a.register&&(row||p.login))return no('Username unavailable.')
        const salt=a.register?newId()+newId():row?.pass.split(':')[0]||newId()
        scrypt(pass,salt,64,(error,result)=>{
          if(error||online.get(id)!==s||locations.has(id))return
          if(a.register){
            try{
              db.prepare('UPDATE profiles SET login=?,pass=? WHERE id=? AND login IS NULL').run(login,salt+':'+result.toString('hex'),id)
              p.login=login;save(p);sync(id);s.emit('signed')
            }catch{no('Username unavailable.')}
          }else{
            if(!row||!timingSafeEqual(result,Buffer.from(row.pass.split(':')[1],'hex'))||person(row.id).banned)return no('Unable to sign in.')
            const key=token()
            db.prepare('UPDATE profiles SET token=? WHERE id=?').run(hash(key),row.id)
            s.emit('switch',key)
          }
        })
        break
      }
      case 'logout':
        if(s.data.crazygames)return
        if(!r){db.prepare('UPDATE profiles SET token=NULL WHERE id=?').run(id);s.emit('switch','')}
        break
      case 'edit':
        if(r)return
        if(hasProfanity(text(a.name,16)))return no('Choose a display name without offensive language.')
        p.name=text(a.name,16)||p.name
        if(Number.isInteger(a.avatar)&&a.avatar>=0&&a.avatar<=8)p.avatar=a.avatar
        save(p);sync(id);presence(id);break
      case 'claim':{
        const today=Math.floor(Date.now()/86400000)
        const weekly=a.week===true,period=weekly?Math.floor((today+3)/7):today
        const k=weekly?'weekly':'daily'
        const progress=p.history.filter(h=>weekly?h.won&&Math.floor((h.at/86400000+3)/7)===period:Math.floor(h.at/86400000)===today).length
        if(p[k]!==period&&progress>=(weekly?5:3)){p.coins+=weekly?150:50;p[k]=period;save(p);sync(id)}
        break
      }
      case 'equip':{
        const slot=Object.keys(catalog).find(k=>catalog[k].includes(a.item))
        if(!slot)return
        if(!p.owned.includes(a.item)){
          if(p.coins<price[a.item])return no('Earn more coins by completing games.')
          p.coins-=price[a.item];p.owned.push(a.item)
        }
        p[slot]=a.item;save(p);sync(id);break
      }
      case 'board':{
        const rows=db.prepare("SELECT data FROM profiles WHERE json_extract(data,'$.games')>0").all().map(row=>JSON.parse(row.data))
        const month=new Date().toISOString().slice(0,7)
        s.emit('board',rows.filter(v=>!v.banned&&(!a.friends||v.id===id||p.friends.includes(v.id))).map(v=>({...brief(v),points:a.season?(v.month===month?v.season:0):v.rp})).sort((a,b)=>b.points-a.points||b.wins-a.wins).slice(0,100))
        break
      }
      case 'social':{
        const uid=text(a.id,8).toUpperCase(),q=person(uid)
        if(!q||id===uid)return no('Check the player ID.')
        if(a.kind==='block'){
          if(!p.blocked.includes(uid))p.blocked.push(uid)
          for(const [u,v] of [[p,q],[q,p]])for(const k of ['friends','requests'])u[k]=u[k].filter(i=>i!==v.id)
        }else if(a.kind==='unblock')p.blocked=p.blocked.filter(i=>i!==uid)
        else if(a.kind==='report'){
          db.prepare('INSERT INTO reports VALUES(?,?,?,?)').run(Date.now(),id,uid,text(a.reason,240))
          return no('Report saved.')
        }else if(q.blocked.includes(id)||p.blocked.includes(uid))return no('Player unavailable.')
        else if(a.kind==='invite'&&r&&r.phase==='waiting'&&p.friends.includes(uid)){
          if(!online.has(uid))return no('Friend is offline.')
          online.get(uid).emit('invite',{code:r.code,name:p.name});return no('Invitation sent.')
        }else if(a.kind==='decline')p.requests=p.requests.filter(v=>v!==uid)
        else if(!p.friends.includes(uid)){
          if(p.requests.includes(uid)){
            p.requests=p.requests.filter(v=>v!==uid)
            p.friends.push(uid);q.friends.push(id)
          }else if(!q.requests.includes(id)){q.requests.push(id);no('Friend request sent.')}
          else no('Request pending.')
        }
        save(p);save(q);sync(id);sync(uid);break
      }
      case 'rooms':
        s.emit('rooms',[...rooms.values()].filter(t=>t.isPublic&&t.phase==='waiting').map(t=>({code:t.code,mode:t.mode,name:t.players.find(v=>v.id===t.host)?.name,max:t.max,count:t.players.length,locked:!!t.password})));break
      case 'create':if(!r)make(p,a);break
      case 'join':{
        if(r)return
        const t=rooms.get(text(a.code,6).toUpperCase())
        if(!t||t.players.some(v=>v.id===id)||t.phase==='queue'||t.mode==='Ranked'||t.mode==='Practice')return no('Room unavailable.')
        if(t.password&&t.password!==hash(text(a.password,32)))return no('Room password required or incorrect.')
        if(t.players.some(v=>!v.bot&&person(v.id).blocked.includes(id)))return no('Room unavailable.')
        if(!a.watch&&(t.phase!=='waiting'||t.players.length>=t.max))return no('Try joining as a spectator.')
        if(t.viewers.length>=25)return no('Room full.')
        attach(t,p,!!a.watch);break
      }
      case 'leave':leave(id);break
      case 'ready':
        if(seat&&r.phase==='waiting'){seat.ready=!seat.ready;update(r)}
        break
      case 'bot':
        if(host&&r.phase==='waiting'&&r.players.length<r.max){addBot(r);update(r)}
        break
      case 'kick':{
        if(!host||r.phase!=='waiting'||id===a.id)return
        const other=r.players.find(m=>m.id===a.id)
        if(other?.bot){r.players.splice(r.players.indexOf(other),1);update(r)}
        else if(other)leave(other.id)
        break
      }
      case 'start':
        if(host&&r.phase==='waiting'){
          if(r.players.length<2||r.players.some(v=>v.id!==id&&!v.ready))return no('You need at least two players, all ready.')
          if(r.rules.teams&&r.players.length%2)return no('Teams need an even player count.')
          begin(r)
        }
        break
      case 'again':
        if(seat&&r.phase==='over'){
          if(r.mode==='Ranked'){leave(id);make(p,{mode:'Ranked',queue:true});return}
          seat.ready=true
          if(r.players.every(m=>m.ready||m.bot)){
            if(r.players.length<2||r.rules.teams&&r.players.length%2)addBot(r)
            for(const m of r.players)m.score=0
            r.out=[];r.rewards=null;begin(r)
          }
          else update(r)
        }
        break
      case 'chat':
        if(s.data.disableChat)return no('Chat is disabled.')
        if(hasProfanity(text(a.message,160)))return no('Message blocked by the profanity filter.')
        if(r&&text(a.message)&&Date.now()-chatAt>480){
          chatAt=Date.now()
          r.chat.push({id,name:p.name,text:text(a.message,160),at:chatAt})
          r.chat=r.chat.slice(-35)
          update(r)
        }
        break
      case 'mic':
        if(s.data.crazygames)return
        if(s.data.disableChat&&a.on)return
        if(seat){seat.mic=!!a.on;update(r)}
        break
      case 'rtc':
        if(s.data.crazygames||online.get(a.to)?.data.crazygames)return
        if(!s.data.disableChat&&!online.get(a.to)?.data.disableChat&&seat?.mic&&r.players.some(v=>v.id===a.to&&v.mic)&&locations.get(a.to)===r)online.get(a.to)?.emit('rtc',{from:id,data:a.data})
        break
      case 'admin':
        if(process.env.FLICK_ADMIN!==id)return
        if(a.ban&&a.ban!==id){
          const target=person(text(a.ban,8))
          if(target){target.banned=!target.banned;save(target);if(target.banned){leave(target.id);online.get(target.id)?.disconnect()}}
        }
        s.emit('admin',{rooms:rooms.size,online:online.size,reports:db.prepare('SELECT * FROM reports ORDER BY at DESC LIMIT 50').all(),events:db.prepare('SELECT * FROM events ORDER BY at DESC LIMIT 10').all()})
        break
      default:if(seat&&r.phase==='playing'&&game.move(r.g,id,a))changed(r)
    }
  })
})
const host=process.env.RENDER==='true'?'0.0.0.0':(process.env.HOST||'127.0.0.1')
server.listen(Number(process.env.PORT||3031),host,()=>{
  const {address,port}=server.address()
  console.log('Flick listening on '+address+' port '+port)
  if(process.platform==='win32'&&process.argv.includes('--open')){
    require('node:child_process').execFile('explorer.exe',['http://127.0.0.1:'+port+'/'])
  }
})

