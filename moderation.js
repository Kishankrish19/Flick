// English text moderation. Extend this list as reports reveal new abuse.
// Boundaries protect ordinary words such as "class", "Scunthorpe", and "assistant".
const words=[
  'fuck','fucker','fuckers','fucking','fucked','motherfucker','motherfucking',
  'shit','shits','shitty','bullshit','bitch','bitches','bastard','bastards',
  'asshole','assholes','arsehole','cunt','cunts','cock','cocks','dick','dicks',
  'dickhead','pussy','porn','porno','pornography','sex','sexy','nude','nudes',
  'nigger','niggers','nigga','niggas','faggot','faggots','fag','retard','retarded',
  'slut','sluts','whore','whores','wanker','twat','kys'
]
const blocked=new Set(words)
const substitutions={'0':'o','1':'i','3':'e','4':'a','5':'s','7':'t','8':'b','@':'a','$':'s','!':'i'}
function normalize(value){
  return value.normalize('NFKD').replace(/\p{M}/gu,'').replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g,'')
    .toLowerCase().replace(/(?<=[a-z])!(?=[a-z])/g,'i').replace(/[0134578@$]/g,c=>substitutions[c])
}
function hasProfanity(value){
  if(typeof value!=='string')return false
  const normalized=normalize(value)
  const tokens=normalized.match(/[a-z]+/g)||[]
  const variants=word=>[word,word.replace(/(.)\1+/g,'$1')]
  if(tokens.some(word=>variants(word).some(v=>blocked.has(v))))return true
  // Detect separated spellings without joining normal words across spaces.
  const punctuated=normalized.replace(/(?<=[a-z])[._*\-]+(?=[a-z])/g,'')
  if((punctuated.match(/[a-z]+/g)||[]).some(word=>variants(word).some(v=>blocked.has(v))))return true
  return /(?:^|[^a-z])f[\s._*\-]+u[\s._*\-]+c[\s._*\-]+k(?:$|[^a-z])/.test(normalized)||
    /\bkill\s+yourself\b/.test(normalized)
}
module.exports={hasProfanity}
