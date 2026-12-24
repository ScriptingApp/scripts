import {getOrg,orgLabel} from "./org"
// Public Musicdex schema: github.com/HolodexNet/Musicdex/src/types
export type Singer={id:string,name:string,alias:string,photo:string,count?:number}
export type SongCut={
  id:string,video:string,title:string,channel:string,artist:string,original:string,art:string,
  start:number,end?:number,date:string,mv:boolean,unknownMode?:boolean,performer?:string,platforms?:[string,string][]
}
export type Sequence={
  id:string,name:string,caption:string,art:string,kind:"live"|"mix"|"radio"|"community"|"songs",
  tracks:SongCut[],video?:string,date?:string
}
export type Discovery={live:Sequence[],mix:Sequence[],radio:Sequence[],community:Sequence[],artists:Singer[],hot:SongCut[]}
export type MusicGroup="mix"|"radio"|"community"
export const musicOrigin="https://music.holodex.net"
export const videoOK=(s:unknown):s is string=>typeof s==="string"&&/^[\w-]{11}$/.test(s)
export const singerOK=(s:unknown):s is string=>typeof s==="string"&&/^UC[\w-]{22}$/.test(s)
export const photo=(id:string)=>singerOK(id)?"https://holodex.net/statics/channelImg/"+id+"/200.png":""
export const still=(id:string)=>videoOK(id)?"https://i.ytimg.com/vi/"+id+"/hqdefault.jpg":""
export const duration=(sec:number)=>{
  const n=Math.max(0,Math.floor(sec)),pad=(x:number)=>String(x).padStart(2,"0")
  return (n>=3600?Math.floor(n/3600)+":"+pad(Math.floor(n/60)%60):Math.floor(n/60))+":"+pad(n%60)
}
const str=(x:unknown)=>typeof x==="string"?x.trim():""
const array=(x:unknown):any[]=>Array.isArray(x)?x:[]
const goodArt=(a:unknown)=>/^https:\/\/(?:[\w-]+\.)*(?:mzstatic\.com|holodex\.net|ggpht\.com|ytimg\.com|googleusercontent\.com)\//i.test(str(a))?str(a).replace(/\/100x100bb\./,"/300x300bb."):""
export function artists(rows:unknown):Singer[]{
  return array(rows).filter(x=>singerOK(x?.id)&&str(x.name)).map(x=>({
    id:x.id,name:x.name,alias:str(x.english_name),photo:goodArt(x.photo)||photo(x.id),
    count:typeof x.song_count==="number"?x.song_count:undefined
  }))
}
export const artistKinds=["原创曲","翻唱","歌回","全部"] as const
export type ArtistKind=typeof artistKinds[number]
const creditKey=(v:string)=>v.normalize("NFKC").toLowerCase().replace(/[\s·・.‐’'-]/g,"")
const coverTitle=/\bcover(?:ed)?\b|歌ってみた|翻唱|カバー/i
// A song performed during karaoke belongs to the stream category even
// when the performer is the original artist. Never infer a cover from missing credits.
export function artistKind(t:SongCut,singer:Singer):ArtistKind|undefined{
  if(t.unknownMode)return
  if(!t.mv)return "歌回"
  if(coverTitle.test(t.title))return "翻唱"
  const original=creditKey(t.original||"")
  if(!original||/^(?:unknown|不明|原唱不明|n\/a|未登録)$/.test(original))return
  const names=[singer.name,singer.alias,t.artist,t.performer].filter((s):s is string=>!!s)
  const aliases=names.flatMap(name=>[name,...name.split(/\s+(?:Channel\b|Ch\b\.?)\s*|\s+\/\s+|【/i)])
    .map(creditKey).filter(Boolean)
  if(aliases.includes(original))return "原创曲"
  if(!aliases.length||/[、,&＆×]|\bfeat\./i.test(t.original))return
  return "翻唱"
}
export function originalMV(t:SongCut){
  if(!t.mv||/\b(?:cover(?:ed)?|karaoke)\b|歌ってみた|翻唱|カバー|歌枠/i.test(t.title))return false
  const key=creditKey
  const original=key(t.original||"")
  if(!original)return false
  const aliases=[t.performer||"",t.artist||"",...(t.artist||"").split(/\s+(?:Channel|Ch\.?)\s*(?:[.／/|-]\s*)?/i)]
  return aliases.some(alias=>key(alias)===original)
}

// Musicdex art can belong to the original recording, even for unrelated covers.
export function validCut(t:SongCut){
  return !!t&&videoOK(t.video)&&typeof t.title==="string"&&Number.isFinite(t.start)&&t.start>=0&&
    (t.end==null||Number.isFinite(t.end)&&t.end>t.start)&&
    [t.artist,t.original,t.performer].every(s=>s==null||typeof s==="string")
}
export function performanceCut(t:SongCut):SongCut{
  const artist=t.artist||t.performer||""
  const art=originalMV(t)&&t.art?t.art:still(t.video)||photo(t.channel)
  return art===t.art&&artist===t.artist?t:{...t,artist,art}
}
export function cuts(list:unknown,video?:any):SongCut[]{
  const tracks:SongCut[]=[]
  for(const v of array(list)){
    if(!v||v.status&&v.status!=="ok")continue
    const id=v.video_id||video?.id
    if(!videoOK(id)||!str(v.name))continue
    const start=Math.floor(Number(v.start??0)),end=Math.floor(Number(v.end))
    if(!Number.isFinite(start)||start<0)continue
    const artist=video?.id===id&&video.channel?.name?video.channel:v.channel||video?.channel
    tracks.push(performanceCut({
      id:str(v.id)||id+"@"+start,video:id,title:v.name,artist:str(artist?.name)||str(artist?.english_name),
      performer:str(artist?.english_name)||undefined,channel:str(artist?.id||v.channel_id),original:str(v.original_artist),mv:v.is_mv===true,unknownMode:typeof v.is_mv!=="boolean"||undefined,
      start,end:Number.isFinite(end)&&end>start?end:undefined,
      date:str(v.available_at||video?.available_at).slice(0,10),art:goodArt(v.art)
    }))
  }
  return tracks
}
export function sequence(p:any,video?:any):Sequence|undefined{
  const id=str(p?.id)
  if(!id||id.length>240||/[/?#\\\r\n]/.test(id))return
  let meta:any={}
  if(id.startsWith(":"))try{meta=JSON.parse(p.description)||{}}catch{}
  const type=id.split("[")[0],author=str(meta.channel?.english_name)||str(meta.channel?.name)
  const kind:Sequence["kind"]=video||type===":video"?"live":p.type==="ugp"?"community":str(p.type).startsWith("radio")?"radio":"mix"
  const titles:Record<string,string>={
    ":video":str(video?.title)||str(meta.title),":weekly":"本周的 "+orgLabel(getOrg()),":latest":orgLabel(getOrg())+" 新歌",
    ":dailyrandom":author||"每日推荐",":artist":author||"艺人电台",":hot":"热门歌曲电台",
    ":mv":id.includes("sort=random")?orgLabel(getOrg())+" 热门歌曲":"近期翻唱和原创"
  }
  const name=titles[type]||str(p.title)
  if(!name||name==="autogen")return
  const source=video?.id||id.match(/^:video\[id=([\w-]{11})\]/)?.[1]
  const tracks=cuts(p.content,video)
  const art=still(source)||goodArt(meta.channel?.photo)||photo(meta.channel?.id)||tracks[0]?.art||
    still(p.art_context?.videos?.[0])||photo(p.art_context?.channels?.[0])||""
  const caption=kind==="live"?str(video?.channel?.name)||tracks[0]?.artist||"":kind==="community"?str(p.description).slice(0,180):type===":dailyrandom"?"每日推荐":kind==="radio"?"电台":orgLabel(getOrg())
  return {id,name,art,caption,tracks,kind,video:source,date:str(video?.available_at||video?.published_at).slice(0,10)||undefined}
}
export function sequences(rows:unknown){
  return array(rows).flatMap(p=>{const s=sequence(p);return s?[s]:[]})
}
export function discovery(data:any,hot:unknown=[]):Discovery{
  const all=distinct(sequences(data?.recommended?.playlists))
  return {
    live:distinct(array(data?.recentSingingStreams).flatMap(x=>{
      const s=sequence(x?.playlist,x?.video)
      return s&&s.tracks.length?[s]:[]
    })),
    mix:all.filter(s=>s.kind==="mix"),radio:all.filter(s=>s.kind==="radio"),
    community:all.filter(s=>s.kind==="community"),artists:distinct(artists(data?.channels)),hot:unique(cuts(hot))
  }
}
export function link(s:Sequence){
  return musicOrigin+(s.video?"/video/"+s.video:(s.kind==="radio"?"/radio/":"/playlists/")+encodeURIComponent(s.id)+"/")
}
export const songURL=(v:SongCut)=>/^[\da-f-]{36}$/i.test(v.id)?musicOrigin+"/song/"+v.id:musicOrigin+"/video/"+v.video
export const playable=(name:string,list:SongCut[]):Sequence=>({id:"",name,caption:"Musicdex",art:list[0]?.art||"",tracks:list,kind:"songs"})
export function unique(list:SongCut[]){
  const seen=new Set<string>()
  return list.filter(t=>{const k=t.video+"@"+t.start;if(seen.has(k))return false;seen.add(k);return true})
}

// Preserve original URLs as fallbacks. Only resize known artwork variants.
export function sharpArt(url:string,width:number){
  if(width<100)return url
  if(width>=240&&/^https:\/\/i\.ytimg\.com\/vi\/[\w-]{11}\/hqdefault\.jpg$/.test(url))
    return url.replace("hqdefault.jpg","maxresdefault.jpg")
  if(/^https:\/\/[\w.-]+\.mzstatic\.com\//i.test(url)){
    const target=width>=240?1000:600
    return url.replace(/\/(\d+)x\1bb\./,(_,side)=>Number(side)<target?"/"+target+"x"+target+"bb.":_)
  }
  return url
}
export function streamType(s:Sequence){
  return s.tracks.length&&s.tracks.every(t=>t.mv)?"MV":"歌回"
}
export function streamBadge(s:Sequence){
  const t=s.tracks[0]
  const label=s.tracks.length===1&&t.end?duration(t.end-t.start):s.tracks.length+" 首"
  return streamType(s)+"  "+label
}
function distinct<T extends {id:string}>(items:T[]){
  const seen=new Set<string>()
  return items.filter(item=>{
    if(seen.has(item.id))return false
    seen.add(item.id)
    return true
  })
}
