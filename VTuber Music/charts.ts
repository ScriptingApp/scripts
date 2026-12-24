import {clean} from "./catalogue"
import type {Member,Song} from "./catalogue"

export const sources=[
  {name:"星街すいせい",artist:"Hoshimachi Suisei",id:"726WiFmWkohzodUxK3XjHX"},
  {name:"宝鐘マリン",artist:"Houshou Marine",id:"5XaBNKQo65yYcjNA8wQPOk"},
  {name:"Mori Calliope",artist:"Mori Calliope",id:"1PhE6rv0146ZTQosoPDjk8"},
]
export const annualID="mora-2026"
export const feed=(id:string)=>id.startsWith("pop_")?"https://open.spotify.com/embed/artist/"+id.slice(4):id===annualID?"https://mora.jp/topics/news/ranking_2026nenkan_vtuber/":"https://kworb.net/spotify/artist/"+id+"_songs.html"
export type Entry={title:string,url:string,total?:number,daily?:number,artist?:string,cover?:string,rank?:number,album?:boolean}
export type Chart={date:string,rows:Entry[],at:number}

function annual(raw:string,members:Member[]):Chart{
  if(!members.length)throw Error("missing roster")
  const allowed=new Set(["hololive IDOL PROJECT","hololive 3rd Generation","FLOW GLOW","秘密結社holoX","ReGLOSS",...members.flatMap(m=>[m.alias,m.name.replace(/^\[Alum\]\s*/,"")])].filter(Boolean).map(norm))
  const rows:Entry[]=[]
  const date=raw.match(/datetime="(\d{4}-\d\d-\d\d)T/)?.[1]
  if(!date||!raw.includes("2026"))throw Error("missing edition")
  for(const album of [false,true]){
    const block=raw.split(album?'id="V-album"':'id="V-single"')[1]?.split(album?'id="V-pickup"':'id="V-album"')[0]||""
    const items=block.split(/<li class="productItem(?: rank\d+)?">/).slice(1)
    if(items.length!==20)throw Error("incomplete ranking")
    for(const [i,part] of items.entries()){
      const item=part.split("</li>")[0]
      const rank=Number(item.match(/alt="(\d+)&#20301;"/)?.[1]||item.match(/>(\d+)<\/span>/)?.[1]||item.match(/alt="(\d+)位"/)?.[1])
      const title=clean(item.match(/class="productTitle">([\s\S]*?)<\/h4>/)?.[1]||"")
      const artist=clean(item.match(/class="productArtist">([\s\S]*?)<\/p>/)?.[1]||"")
      const path=item.match(/href="(?:https:\/\/mora\.jp)?(\/package\/[^"]+)"/)?.[1]
      const cover=item.match(/src="(https:\/\/cf\.mora\.jp\/contents\/[^"]+)"/)?.[1]
      if(rank!==i+1||!artist||!title||!path)throw Error("invalid entry "+(i+1))
      if(!artist.split(/\s+(?:&|×)\s+|、|,\s*/).every(n=>allowed.has(norm(n))))continue
      rows.push({rank,album,title,artist,cover,url:"https://mora.jp"+clean(path)})
    }
    if(!rows.some(r=>r.album===album))throw Error("no matching works")
  }
  return {date,rows,at:Date.now()}
}
export function parseChart(id:string,raw:string,members:Member[]=[]):Chart{
  if(id.startsWith("pop_"))return popularChart(id.slice(4),raw)
  if(id===annualID)return annual(raw,members)
  const rows:Entry[]=[]
  let date=""
  const source=sources.find(s=>s.id===id)
  if(!source||!raw.includes("<title>"+source.artist+" - Spotify Top Songs</title>"))throw Error("artist")
  date=raw.match(/Last updated:\s*(\d{4}\/\d\d\/\d\d)/)?.[1].replace(/\//g,"-")||""
  const seen=new Set<string>()
  for(const [,url,name,total,daily] of raw.matchAll(/<a href="(https:\/\/open\.spotify\.com\/track\/[a-zA-Z0-9]{22})"[^>]*>([^<]+)<\/a><\/div><\/td>\s*<td>([\d,]+)<\/td>\s*<td>([\d,]*)<\/td>/g)){
    if(seen.has(url))continue
    seen.add(url)
    rows.push({url,title:name.replace(/&amp;/g,"&").replace(/&#39;/g,"'").replace(/&quot;/g,'"'),total:Number(total.replace(/,/g,"")),daily:daily?Number(daily.replace(/,/g,"")):undefined})
  }
  if(!rows.length||!date)throw Error("chart unavailable")
  return {date,rows,at:Date.now()}
}
export function ordered(chart:Chart,daily:boolean){
  return daily?chart.rows.filter(r=>r.daily!=null).sort((a,b)=>b.daily!-a.daily!):chart.rows.slice().sort((a,b)=>(b.total||0)-(a.total||0))
}

const norm=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/\s/g,"")
export function recommend(songs:Song[],members:Member[],stars:string[],recent:Song[]){
  const favorites=new Set(members.filter(m=>stars.includes(m.url)).flatMap(m=>[m.name,m.alias]).filter(Boolean).map(norm))
  const seen=new Set(recent.map(s=>s.url))
  const ranked=songs.slice(0,12).map((s,i)=>{
    const names=s.artist.split(/\s*(?:,|、| & | × | feat\. )\s*/i).map(norm)
    const favorite=names.some(n=>favorites.has(n))
    const opened=seen.has(s.url)
    return {s,names,reason:favorite?"收藏艺人":i===0?"官网上新":opened?"近期发行":"新作推荐",score:(favorite?30:0)+(opened?0:15)-i}
  }).sort((a,b)=>b.score-a.score)
  const used=new Set<string>(),chosen:typeof ranked=[],rest:typeof ranked=[]
  for(const item of ranked){
    if(item.names.some(n=>used.has(n)))rest.push(item)
    else {chosen.push(item);item.names.forEach(n=>used.add(n))}
  }
  return chosen.concat(rest).slice(0,5)
}

export const statsSite="https://holo-spotify-stats.jirikunes.eu/"
export type Audience={id:string,date:string,listeners:number,followers:number}
export const artistKey=(name:string)=>norm(name.replace("Cecillia Immergreen","Cecilia Immergreen").replace("Kogane Niko","Koganei Niko").replace(/^\[(?:Alum|Affiliate)\]\s*/i,"")).replace(/[-’']/g,"")
export function audience(raw:string){
  const result:Record<string,Audience>={}
  for(const entry of JSON.parse(raw)){
    if(!entry?.name||!entry.stats)continue
    const date=Object.keys(entry.stats).reduce((a,b)=>/^\d{4}-\d\d-\d\d$/.test(b)&&b>a?b:a,"")
    if(!date)continue
    const {monthlyListeners:listeners,followers}=entry.stats[date]
    if([listeners,followers].every(n=>Number.isSafeInteger(n)&&n>=0))
      if(/^[a-zA-Z0-9]{22}$/.test(entry.id))result[artistKey(entry.name)]={id:entry.id,date,listeners,followers}
  }
  if(!Object.keys(result).length)throw Error("no artist stats")
  return result
}
export function thumbnail(raw:string):string|undefined{
  const url=JSON.parse(raw)?.thumbnail_url
  return typeof url==="string"&&/^https:\/\/(?:i\.scdn\.co|[\w-]+\.spotifycdn\.com)\/image\/[a-z0-9]+$/i.test(url)?url:undefined
}

export function popularChart(id:string,raw:string):Chart{
  const payload=raw.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1]
  const artist=JSON.parse(payload||"{}").props?.pageProps?.state?.data?.entity
  if(!artist||artist.id!==id||artist.type!=="artist")throw Error("unexpected artist")
  const rows:Entry[]=[]
  for(const t of artist.trackList||[]){
    const track=t.uri?.match(/^spotify:track:([a-zA-Z0-9]{22})$/)?.[1]
    if(track&&t.title)rows.push({title:t.title,artist:t.subtitle,url:"https://open.spotify.com/track/"+track})
  }
  if(!rows.length)throw Error("no tracks")
  return {rows,at:Date.now(),date:""}
}
