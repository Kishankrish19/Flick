const {test}=require('node:test')
const assert=require('node:assert/strict')
const {hasProfanity}=require('../moderation')
test('blocks profanity, mixed case, common substitutions and separated spellings',()=>{
  for(const value of ['fuck','FUCK!','sh1t','f.u.c.k','f u c k','fuuuck','f\u200Buck','b!tch','kill yourself']){
    assert.equal(hasProfanity(value),true,value)
  }
})
test('allows ordinary chat, emoji, and words containing harmless substrings',()=>{
  for(const value of ['Good game!','Nice move','🔥','class','assistant','Scunthorpe','I like this classic game','ship it']){
    assert.equal(hasProfanity(value),false,value)
  }
  assert.equal(hasProfanity({message:'hi'}),false)
})
