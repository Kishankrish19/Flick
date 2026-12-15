const {randomInt,randomUUID}=require('node:crypto')
const colors=['red','blue','green','yellow']
const specials=['shield','bomb','swap','freeze','mirror','mystery','steal','bolt']
const defaults={seconds:20,penalty:true,challenge:true,stack2:false,stack4:false,jump:false,swap70:false,force:false,until:false,multi:false,teams:false,chaos:false,series:false}
function shuffle(a){
  for(let i=a.length-1;i>0;i--){
    const j=randomInt(i+1)
    ;[a[i],a[j]]=[a[j],a[i]]
  }
  return a
}
function deck(chaos,n){
  const cards=[]
  function add(color,value){cards.push({color,value,id:randomUUID().slice(0,13)})}
  for(let i=0;i<(n>6?2:1);i++){
    for(const c of colors){
      add(c,'0')
      for(let j=0;j<2;j++) for(const v of [...'123456789','skip','reverse','+2']) add(c,v)
      add(c,'bolt')
      add('wild','wild')
      add('wild','+4')
    }
    if(chaos) for(let j=0;j<2;j++) specials.slice(0,-1).forEach((v,k)=>add(colors[(k+j*2)%4],v))
  }
  return shuffle(cards)
}
const last=g=>g.pile.at(-1)
function create(players,options={}){
  const rules={...defaults,...options}
  const stock=deck(rules.chaos,players.length)
  const pile=stock.splice(stock.findIndex(c=>/^\d$/.test(c.value)),1)
  const seats=players.map(p=>({id:p.id,name:p.name,hand:stock.splice(-7),frozen:false,shield:false,mirror:false}))
  const g={rules,seats,stock,pile,color:pile[0].color,dir:1,seq:0,log:[],round:randomUUID(),turn:0}
  startTurn(g,randomInt(seats.length))
  log(g,'Cards dealt. '+seats[g.turn].name+' starts.')
  return g
}
function log(g,msg){g.log.push(msg); if(g.log.length>40)g.log.shift()}
function take(g,p,n){
  let count=0
  while(count<n){
    if(!g.stock.length){
      if(g.pile.length<2)break
      g.stock=shuffle(g.pile.splice(0,g.pile.length-1))
    }
    p.hand.push(g.stock.pop())
    count++
  }
  if(g.missed===p.id&&count)g.missed=null
  return count
}
function next(g,i=g.turn){return (i+g.dir+g.seats.length)%g.seats.length}
function startTurn(g,i){
  g.turn=i
  g.drawn=null
  g.declared=null
  g.until=Date.now()+g.rules.seconds*1000
  g.botAt=Date.now()+1200+randomInt(750)
}
function advance(g,i=next(g)){
  while(g.seats[i].frozen){
    g.seats[i].frozen=false
    log(g,g.seats[i].name+' is frozen!')
    i=next(g,i)
  }
  startTurn(g,i)
}
function identical(a,b){return a.value===b.value&&a.color===b.color}
function legal(g,p,c){
  if(g.winner||!c)return false
  if(p!==g.seats[g.turn])return g.rules.jump&&!g.attack&&!g.drawn&&!p.frozen&&identical(last(g),c)
  if(g.attack)return g.attack.value===c.value&&g.rules[c.value==='+2'?'stack2':'stack4']
  if(g.drawn)return c.id===g.drawn
  return c.color==='wild'||g.color===c.color||last(g).value===c.value
}
function finish(g){
  const win=g.seats.find(s=>s.id===g.firstOut&&!s.hand.length)||g.seats.find(s=>!s.hand.length)
  if(win&&!g.attack){
    g.winner=win.id
    log(g,win.name+' wins!')
  }
}
function resolve(g,challenge=false){
  const a=g.attack,p=g.seats[g.turn],sender=g.seats[a.from]
  g.attack=null
  if(challenge&&a.illegal){
    log(g,'Caught! '+sender.name+' draws '+take(g,sender,a.count)+'.')
    startTurn(g,g.turn)
  }else{
    log(g,(challenge?'Challenge failed! ':'')+p.name+' draws '+take(g,p,a.count+(challenge?2:0))+'.')
    advance(g)
  }
  finish(g)
}
function attack(g,value,count,illegal){
  const i=next(g),target=g.seats[i],sender=g.seats[g.turn]
  count+=g.attack?.count||0
  g.attack=null
  if(target.shield||target.mirror){
    if(target.shield){target.shield=false;log(g,target.name+' blocked the draw.')}
    else{target.mirror=false;log(g,sender.name+' draws '+take(g,sender,count)+' from Mirror!')}
    advance(g,i)
    return
  }
  g.attack={value,count,illegal,from:g.turn,challenge:value==='+4'&&g.rules.challenge}
  startTurn(g,i)
  if(!g.attack.challenge&&!target.hand.some(c=>legal(g,target,c)))resolve(g)
}
function play(g,p,a,c){
  const r=g.rules
  if(c.color==='wild'&&!colors.includes(a.color))return false
  const illegal=c.value==='+4'&&p.hand.some(k=>k.color===g.color)
  if(illegal&&!r.challenge)return false
  let v=c.value
  const needs=['swap','steal','freeze'].includes(v)||(v==='7'&&r.swap70)
  const target=g.seats.find(s=>s.id===a.target&&s!==p)
  if(needs&&!target)return false
  const many=a.all&&r.multi&&!g.drawn
  const used=p.hand.filter(k=>k===c||(many&&identical(k,c)))
  p.hand=p.hand.filter(k=>!used.includes(k))
  if(!p.hand.length&&!g.firstOut)g.firstOut=p.id
  g.pile.push(...used)
  g.missed=null
  g.turn=g.seats.indexOf(p)
  g.color=c.color==='wild'?a.color:c.color
  const called=g.declared===p.id||a.call===true
  if(v==='mystery')v=['bomb','shield','mirror','bolt','reverse','skip'][randomInt(6)]
  const label=c.value==='mystery'?'Mystery → '+v:c.value
  log(g,p.name+' played '+(used.length>1?used.length+' × ':'')+label+(c.color==='wild'?' · '+g.color:''))
  if(v==='+2'||v==='+4')attack(g,v,Number(v)*used.length,illegal)
  else{
    if(v==='reverse')g.dir*=-1
    if(v==='shield'||v==='mirror')p[v]=true
    if(v==='freeze')target.frozen=true
    if(v==='bomb')g.seats.forEach(s=>{if(s!==p)take(g,s,2)})
    if(p.hand.length){
      if(v==='swap'||(v==='7'&&r.swap70))[p.hand,target.hand]=[target.hand,p.hand]
      if(v==='steal')p.hand.push(...target.hand.splice(randomInt(target.hand.length),1))
      if(v==='0'&&r.swap70){
        const hands=g.seats.map(s=>s.hand)
        hands.forEach((h,i)=>g.seats[next(g,i)].hand=h)
      }
    }
    const skip=v==='skip'||(v==='reverse'&&g.seats.length===2)
    advance(g,v==='bolt'?g.turn:skip?next(g,next(g)):next(g))
  }
  if(p.hand.length===1){
    if(!called&&r.penalty)g.missed=p.id
    else log(g,p.name+' called Flick!')
  }
  finish(g)
  return true
}
function move(g,id,a){
  const p=g.seats.find(s=>s.id===id)
  if(!p||g.winner||a.round!==g.round||a.seq!==g.seq)return false
  const own=p===g.seats[g.turn]
  if(a.type==='call'){
    if(p.id===g.missed){g.missed=null;log(g,p.name+' called Flick!')}
    else if(own&&p.hand.length>=2&&(p.hand.length===2||g.rules.multi)&&!g.declared)g.declared=p.id
    else return false
  }else if(a.type==='catch'&&g.missed&&g.missed!==id){
    const missed=g.seats.find(s=>s.id===g.missed)
    log(g,missed.name+' was caught! +'+take(g,missed,2))
    g.missed=null
  }else if(a.type==='play'){
    const c=p.hand.find(k=>k.id===a.card)
    if(!legal(g,p,c)||!play(g,p,a,c))return false
  }else if(!own)return false
  else if(g.attack&&(a.type==='draw'||(a.type==='challenge'&&g.attack.challenge))){
    g.missed=null
    resolve(g,a.type==='challenge')
  }else if(a.type==='pass'&&g.drawn&&!g.rules.force){
    log(g,p.name+' passed.')
    advance(g)
  }else if(a.type==='draw'&&!g.drawn&&!g.attack){
    g.missed=null
    let n=0,card
    while(take(g,p,1)){
      n++
      const c=p.hand.at(-1)
      if(legal(g,p,c)&&!(c.value==='+4'&&!g.rules.challenge&&p.hand.some(k=>k.color===g.color))){card=c;break}
      if(!g.rules.until)break
    }
    log(g,n?p.name+' drew '+n+'.':'Deck empty. Turn passed.')
    if(card){g.drawn=card.id;g.botAt=Date.now()+700;g.until=Math.max(g.until,Date.now()+4000)}
    else advance(g)
  }else return false
  g.seq++
  return true
}
function auto(g,timeout=false){
  const p=g.seats[g.turn]
  const send=a=>move(g,p.id,{...a,seq:g.seq,round:g.round})
  if(!timeout&&g.missed&&g.missed!==p.id&&randomInt(3)===0)return send({type:'catch'})
  if(timeout&&(!g.drawn||!g.rules.force))return send({type:g.drawn?'pass':'draw'})
  const c=p.hand.find(k=>legal(g,p,k)&&!(k.value==='+4'&&p.hand.some(j=>j.color===g.color)))
  if(!c)return send({type:g.attack?.challenge&&randomInt(5)===0?'challenge':'draw'})
  const n=g.seats.filter(s=>s!==p).sort((a,b)=>a.hand.length-b.hand.length)[0]
  const count=color=>p.hand.filter(k=>k.color===color).length
  const color=[...colors].sort((a,b)=>count(b)-count(a))[0]
  return send({type:'play',card:c.id,color,target:n.id,call:randomInt(10)!==0})
}
function view(g,id){
  const p=g.seats.find(s=>s.id===id)
  return {round:g.round,seq:g.seq,color:g.color,dir:g.dir,until:g.until,turn:g.seats[g.turn].id,
    players:g.seats.map(({hand,...s})=>({...s,count:hand.length})),log:g.log.slice(-8),
    hand:p?.hand||[],top:last(g),remaining:g.stock.length,missed:g.missed,winner:g.winner,
    drawn:!!g.drawn,called:g.declared===id,attack:g.attack&&{count:g.attack.count,challenge:g.attack.challenge},
    playable:p?p.hand.filter(c=>legal(g,p,c)&&(g.rules.challenge||c.value!=='+4'||!p.hand.some(k=>k.color===g.color))).map(c=>c.id):[]}
}
function points(hand){
  return hand.reduce((sum,c)=>sum+(c.color==='wild'?50:/^\d$/.test(c.value)?Number(c.value):20),0)
}
module.exports={create,move,view,auto,defaults,deck,points}
