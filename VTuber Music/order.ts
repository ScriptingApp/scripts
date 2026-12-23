import {validCut,performanceCut,type SongCut,type Sequence} from "./musicModel"

// Queued songs take priority over the remaining playlist, as in Musicdex.
export type Order={
  song:SongCut,source:Sequence,manual:SongCut[],next:number[],history:SongCut[],
  shuffle:boolean,repeat:"none"|"all"|"one",revision:number,finished:boolean
}
function shuffled(a:number[]){
  const out=a.slice()
  for(let i=out.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1))
    const swap=out[j];out[j]=out[i];out[i]=swap
  }
  return out
}
const indices=(s:Sequence)=>s.tracks.map((_,i)=>i)
export function start(source:Sequence,pos=0,prior?:Order):Order{
  if(!source.tracks[pos])throw Error("无法播放此曲目")
  const radio=source.kind==="radio"
  const shuffle=!!prior?.shuffle&&!radio
  const rest=indices(source).slice(pos+1)
  return {song:source.tracks[pos],source,manual:prior?.manual||[],next:shuffle?shuffled(rest):rest,
    history:[],shuffle,repeat:radio?"none":prior?.repeat||"none",revision:(prior?.revision||0)+1,finished:false}
}
export function addTracks(q:Order|undefined,source:Sequence){
  if(!q||q.finished)return start(source)
  return {...q,manual:q.manual.concat(source.tracks)}
}
export function upcoming(q:Order){return q.manual.concat(q.next.map(i=>q.source.tracks[i]))}
export function toggleShuffle(q:Order):Order{
  if(q.source.kind==="radio")return q
  return {...q,shuffle:!q.shuffle,next:q.shuffle?q.next.slice().sort((a,b)=>a-b):shuffled(q.next)}
}
export function cycle(q:Order):Order{
  return {...q,repeat:q.repeat==="none"?(q.source.kind==="radio"?"one":"all"):q.repeat==="all"?"one":"none"}
}
function promote(q:Order,song:SongCut):Order{
  return {...q,song,history:[q.song,...q.history.slice(0,99)],revision:q.revision+1,finished:false}
}
export function select(q:Order,i:number):Order{
  if(i<0||i>=q.next.length+q.manual.length)return q
  if(i<q.manual.length)return promote({...q,manual:q.manual.slice(i+1)},q.manual[i])
  const j=i-q.manual.length
  return promote({...q,manual:[],next:q.next.slice(j+1)},q.source.tracks[q.next[j]])
}
export function remove(q:Order,i:number):Order{
  return i<q.manual.length?{...q,manual:q.manual.filter((_,j)=>i!==j)}:{...q,next:q.next.filter((_,j)=>j!==i-q.manual.length)}
}
export function previous(q:Order):Order{
  if(!q.history.length)return {...q,revision:q.revision+1,finished:false}
  return {...q,manual:[q.song,...q.manual],song:q.history[0],history:q.history.slice(1),revision:q.revision+1,finished:false}
}
export function advance(q:Order,byHand=false):Order{
  if(!byHand&&q.repeat==="one")return {...q,revision:q.revision+1,finished:false}
  if(q.manual.length||q.next.length)return select(q,0)
  if(q.repeat==="all"&&q.source.kind!=="radio"){
    const order=indices(q.source)
    return select({...q,next:q.shuffle?shuffled(order):order},0)
  }
  return {...q,finished:true}
}

export type PersonalList={id:string,name:string,tracks:SongCut[]}
export function moveTrack<T>(list:T[],from:number,to:number){
  if(from===to||Math.min(from,to)<0||Math.max(from,to)>=list.length)return list
  const copy=list.slice()
  copy.splice(to,0,...copy.splice(from,1))
  return copy
}
export function playNext(q:Order,index:number):Order{
  const song=upcoming(q)[index]
  if(!song||index===0)return q
  const rest=remove(q,index)
  return {...rest,manual:[song,...rest.manual]}
}

const queueKey="dex_queue_v1",positionKey="dex_position_v1"
export function restoreQueue(){
  const q=Storage.get<Order>(queueKey)
  if(!q||!validCut(q.song)||!Array.isArray(q.source?.tracks)||!Array.isArray(q.manual)||
     !Array.isArray(q.history)||!Array.isArray(q.next)||!q.source.tracks.every(validCut)||!q.manual.every(validCut)||!q.history.every(validCut)||
     q.next.some(i=>!Number.isInteger(i)||!q.source.tracks[i]))return undefined
  const tracks=q.source.tracks.map(performanceCut)
  const art=q.source.art===q.source.tracks[0]?.art?tracks[0]?.art||"":q.source.art
  return {...q,song:performanceCut(q.song),manual:q.manual.map(performanceCut),
    history:q.history.map(performanceCut),source:{...q.source,tracks,art}}
}
export function storeQueue(q?:Order){
  if(!q){
    Storage.remove(queueKey)
    Storage.remove(positionKey)
    return
  }
  return Storage.set(queueKey,q)
}
export function checkpoint(q:Order,seconds:number){
  return Storage.set(positionKey,{revision:q.revision,video:q.song.video,start:q.song.start,seconds})
}
export function lastPosition(q?:Order){
  if(!q||q.finished)return
  const p=Storage.get<{revision:number,video:string,start:number,seconds:number}>(positionKey)
  if(p&&p.revision===q.revision&&p.video===q.song.video&&p.start===q.song.start&&Number.isFinite(p.seconds))return p
}
