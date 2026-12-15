const {test}=require('node:test')
const assert=require('node:assert/strict')
const {create,auto,view,move}=require('../engine')
const players=n=>Array.from({length:n},(_,i)=>({id:`P${i}`,name:`Player ${i}`}))
const card=(value,color='red')=>({color,value,id:color+value})
const start=(options={})=>{
  const g=create(players(3),options)
  g.turn=0
  g.color='red'
  g.pile=[card('3')]
  return g
}
const send=(g,type,data={},i=g.turn)=>move(g,g.seats[i].id,{type,seq:g.seq,round:g.round,...data})
test('private hands, invalid moves and replay protection',()=>{
  const g=start()
  const p=g.seats[0]
  p.hand=[card('8'),card('2','blue')]
  const watch=view(g,'watch')
  assert.deepEqual(watch.hand,[])
  assert.equal(watch.stock,undefined)
  assert.equal(view(g,'P0').players[1].hand,undefined)
  assert.equal(send(g,'draw',{},1),false)
  assert.equal(send(g,'play',{card:'blue2'}),false)
  const a={type:'play',card:'red8',seq:0,round:g.round}
  assert.equal(move(g,'P0',a),true)
  assert.equal(move(g,'P0',a),false)
  assert.equal(g.missed,'P0')
  assert.equal(send(g,'catch'),true)
  assert.equal(p.hand.length,3)
})
test('declaring protects the player and Bolt gives another turn',()=>{
  const g=start()
  g.seats[0].hand=[card('bolt'),card('6')]
  assert.ok(send(g,'call'))
  assert.ok(send(g,'play',{card:'redbolt'}))
  assert.equal(g.turn,0)
  assert.ok(!g.missed)
  assert.ok(send(g,'play',{card:'red6'}))
  assert.equal(g.winner,'P0')
})
test('draw four challenge never exposes the private verdict',()=>{
  for(const illegal of [true,false]){
    const g=start()
    g.seats[0].hand=[card('+4','wild'),card('1',illegal?'red':'blue')]
    assert.ok(send(g,'play',{card:'wild+4',color:'blue'}))
    assert.equal(view(g,'P1').attack.illegal,undefined)
    assert.ok(send(g,'challenge'))
    assert.equal(g.seats[0].hand.length,illegal?5:1)
    assert.equal(g.seats[1].hand.length,illegal?7:13)
    assert.equal(g.turn,illegal?1:2)
  }
})
test('draw locks the hand and passing is optional unless forced',()=>{
  for(const force of [true,false]){
    const g=start({force})
    g.seats[0].hand=[card('3')]
    g.stock.push(card('2'))
    assert.ok(send(g,'draw'))
    assert.deepEqual(view(g,'P0').playable,['red2'])
    assert.equal(send(g,'pass'),!force)
    if(force)assert.ok(send(g,'play',{card:'red2'}))
  }
})
test('stacked draw two and reverse',()=>{
  const g=start({stack2:true})
  g.seats[0].hand=[card('+2'),card('6')]
  g.seats[1].hand=[card('+2','green'),card('7')]
  g.seats[2].hand=[card('2')]
  assert.ok(send(g,'play',{card:'red+2'}))
  assert.ok(send(g,'play',{card:'green+2'}))
  assert.equal(g.seats[2].hand.length,5)
  assert.equal(g.turn,0)
})
test('multiple table sizes, no card duplication through a full match',()=>{
  for(let n=2;n<=10;n++){
    const g=create(players(n),{chaos:true,stack2:true,stack4:true,swap70:true})
    const all=()=>g.stock.concat(g.pile,...g.seats.map(v=>v.hand))
    const total=all().length
    assert.ok(g.seats.every(v=>v.hand.length===7))
    while(!g.winner&&g.seq<5000){
      assert.ok(auto(g))
      assert.equal(all().length,total)
      assert.equal(new Set(all().map(c=>c.id)).size,total)
    }
    assert.ok(g.winner)
  }
})

test('series points count number, action, and wild cards',()=>{
  assert.equal(require('../engine').points([card('7'),card('bolt'),card('+4','wild')]),77)
})
test('a shield prevents an attack and preserves the target turn',()=>{
  const g=start({chaos:true})
  g.seats[1].shield=true
  g.seats[0].hand=[card('+2'),card('3')]
  assert.ok(send(g,'play',{card:'red+2'}))
  assert.equal(g.seats[1].hand.length,7)
  assert.equal(g.seats[1].shield,false)
  assert.equal(g.turn,1)
})
test('reverse changes order and a last-card attack resolves before the win',()=>{
  const g=start()
  g.seats[0].hand=[card('reverse'),card('1')]
  assert.ok(send(g,'play',{card:'redreverse'}))
  assert.equal(g.dir,-1)
  assert.equal(g.turn,2)
  g.seats[2].hand=[card('+4','wild')]
  assert.ok(send(g,'play',{card:'wild+4',color:'red'}))
  assert.ok(!g.winner)
  assert.ok(send(g,'draw'))
  assert.equal(g.winner,'P2')
  assert.equal(g.seats[1].hand.length,11)
})

