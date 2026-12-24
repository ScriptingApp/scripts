export type Song={url:string,title:string,artist:string,cover:string,kind?:string,date?:string,count?:number,apple?:string,alt?:string,genre?:string}
export type Track={name:string,duration?:number,artist?:string}
export type Info={date:string,hub:string,tracks:Track[],links:[string,string][],artist?:string,code?:string,genre?:string,rights?:string,kind?:string,description?:string}
const base="https://hololive.hololivepro.com/en/"
export const pageURL=(page:number)=>base+"music/?paged="+page
export const rosterURL=base+"talents/"
export type Member={url:string,name:string,alias:string,avatar:string}
const artPrefix="https://hololive.hololivepro.com/wp-content/"
const validPage=(url:string,root:string)=>url?.startsWith(root)&&/^[-\w]+\/?$/.test(url.slice(root.length))
export const officialSong=(s:Song)=>validPage(s.url,base+"music/")&&s.cover?.startsWith(artPrefix)
function artwork(body:string){return clean(body.match(/<img[^>]*?\ssrc="([^"]+)"/i)?.[1]||"")}
export function roster(html:string){
  const rows=new Map<string,Member>()
  for(const [,url,body] of html.matchAll(/<a\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)){
    if(!validPage(url,rosterURL))continue
    const h=body.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i)?.[1]||""
    const name=clean(h.split("<span")[0]),alias=clean(h.match(/<span[^>]*>(.*?)<\/span>/)?.[1]||"")
    const avatar=artwork(body)
    if(name&&avatar.startsWith(artPrefix))rows.set(url,{url,name,alias,avatar})
  }
  if(!rows.size)throw Error("成员列表暂不可用")
  return [...rows.values()]
}
export function clean(raw:string){
  return raw.replace(/<[^>]*>/g,"").replace(/&#(x[0-9a-f]+|\d+);/gi,(_,n:string)=>{
    const value=/^x/i.test(n)?parseInt(n.slice(1),16):Number(n)
    return value<=0x10ffff?String.fromCodePoint(value):""
  }).replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&nbsp;/g," ").replace(/&amp;/g,"&").trim()
}
export function catalogue(html:string,member?:string){
  const rows=new Map<string,Song>()
  for(const [,url,body] of html.matchAll(/<a\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)){
    if(!validPage(url,base+"music/"))continue
    const title=clean(body.match(member?/<p class="txt">([\s\S]*?)<\/p>/i:/<h3[^>]*>([\s\S]*?)<\/h3>/i)?.[1]||"")
    if(member&&/>idol-project<\/p>/i.test(body))continue
    const kind=/>album<\/p>/i.test(body)?"专辑":/>single<\/p>/i.test(body)?"单曲":undefined
    const artist=member?"":clean(body.match(/<p>([\s\S]*?)<\/p>/i)?.[1]||"")
    const song={url,title,artist,kind,cover:artwork(body)}
    if(title&&(member||artist)&&officialSong(song))rows.set(url,song)
  }
  if(!rows.size&&(!member||!html.includes(rosterURL)))throw Error("官方列表暂不可用")
  return {songs:[...rows.values()],next:!member&&/class="next page-numbers"/.test(html)}
}
export function release(html:string):Info{
  const hub=clean(html.match(/<a[^>]*class="link_btn"[^>]*href="(https:\/\/[^"]+)"/i)?.[1]||"")
  const date=html.match(/class="price_release"[^>]*>[\s\S]*?(\d{4}\/\d{1,2}\/\d{1,2})/)?.[1]||""
  const artist=clean(html.match(/<h1>\s*<span>(.*?)<\/span>/i)?.[1]||"")
  const code=html.match(/Product number[：:]\s*([\w-]+)/i)?.[1]
  const body=html.match(/<!--content-->\s*<div class="txt_box">([\s\S]*?)<\/div>/)?.[1]||""
  const description=clean(body.replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi,"").replace(/<br\s*\/?>|<\/p>/gi,"\n")).replace(/\n{3,}/g,"\n\n")
  return {artist,code,description,date,hub:/^https:\/\/(?:[\w-]+\.)?lnk\.to\//.test(hub)?hub:"",tracks:[],links:[]}
}
const ytMusic="https://music.youtube.com/"
// Musicdex identifies a performance by video_id and start, even within a long stream.
export function ytWatch(video:string,start=0){
  if(!/^[\w-]{11}$/.test(video)||!Number.isFinite(start)||start<0)return
  return ytMusic+"watch?v="+video+"&t="+Math.floor(start)
}
const icons=[["Apple Music","music.png"],["Spotify","spotify.png"],["YouTube Music","youtubeMusic.png"]]
function directPlatform(name:string,url:string){
  if(name==="Apple Music")return /^https:\/\/music\.apple\.com\/(?:[a-z]{2}\/)?(?:album|song)\//i.test(url)
  if(name==="Spotify")return /^https:\/\/open\.spotify\.com\/(?:intl-[\w-]+\/)?(?:album|track)\/[a-zA-Z0-9]{22}(?:[?#/]|$)/.test(url)
  return name==="YouTube Music"&&/^https:\/\/music\.youtube\.com\/watch\?v=[\w-]{11}&t=\d+$/.test(url)
}
export function releaseLinks(links:Info["links"],song?:{video:string,start:number}){
  return icons.flatMap(([name,icon])=>{
    const url=name==="YouTube Music"?(song&&ytWatch(song.video,song.start)):
      links.find(([n,url])=>n===name&&directPlatform(n,url))?.[1]
    return url?[{label:name,icon,url}]:[]
  })
}
export function services(html:string){
  const links:[string,string][]=[]
  for(const [name,host] of [["Apple Music","music.apple.com"],["Spotify","open.spotify.com"]]){
    const url=[...html.matchAll(/href="(https:\/\/[^"]+)"/g)].map(m=>clean(m[1])).find(v=>v.startsWith("https://"+host+"/")&&!v.includes("app=itunes"))
    if(url)links.push([name,url])
  }
  const tracks:Track[]=[]
  const raw=html.match(/\btracks:\s*(\[.*\])\s*,?\s*$/m)?.[1]
  if(raw)try{
    for(const t of JSON.parse(raw)){
      if(typeof t.track==="string"&&t.track.trim()&&typeof t.mediaServiceName==="string")
        tracks.push({name:t.track.trim()})
    }
  }catch{}
  return {links,tracks}
}
export function albumRef(links:Info["links"]){
  const url=links.find(([name])=>name==="Apple Music")?.[1]
  const m=url?.match(/^https:\/\/music\.apple\.com\/([a-z]{2})\/album\/(?:[^/?]+\/)?(\d+)(?:[/?#]|$)/)
  if(m)return {country:m[1],id:m[2]}
}
type Ref={country:string,id:string}
const api="https://itunes.apple.com/"
export const lookup=(ref:Ref)=>api+"lookup?id="+ref.id+"&entity=song&country="+ref.country
export const searchArtist=(name:string)=>api+"search?term="+encodeURIComponent(name).replace(/%20/g,"+")+"&country=jp&entity=musicArtist&limit=10&lang=en_us"
export const library=(id:number)=>api+"lookup?id="+id+"&entity=album&country=jp&limit=200&lang=en_us"
const norm=(v:string)=>v.normalize("NFKC").toLowerCase().replace(/[\s’'・!！]/g,"")
export function candidate(raw:string,m:Member):number|undefined{
  const names=[m.name,m.alias].filter(Boolean)
  const a=JSON.parse(raw).results.filter((t:any)=>Number.isSafeInteger(t.artistId)&&names.some(n=>norm(n)===norm(t.artistName)))
  return (a.find((t:any)=>names.includes(t.artistName))||a[0])?.artistId
}
const kindOf=(name:string)=>/ - single$/i.test(name)?"单曲":/ - ep$/i.test(name)?"EP":"专辑"
const isApple=(url:string)=>/^https:\/\/music\.apple\.com\/[a-z]{2}\/album\/(?:[^/?]+\/)?\d+(?:[/?#]|$)/.test(url)
export const validSong=(s:Song)=>officialSong(s)||(isApple(s.url)&&/^https:\/\/[\w.-]+\.mzstatic\.com\//.test(s.cover))
export function byRelease(rows:Song[],oldest=false){
  return rows.slice().sort((a,b)=>{
    if(!a.date||!b.date)return Number(!!b.date)-Number(!!a.date)
    return oldest?a.date.localeCompare(b.date):b.date.localeCompare(a.date)
  })
}
export function discography(raw:string,id:number,official:Song[]){
  const titles=new Map<string,Song>()
  for(const s of official)for(const t of [s.title,s.alt])if(t)titles.set(norm(t),s)
  const rows=new Map<string,Song>()
  let matches=0
  for(const t of JSON.parse(raw).results){
    if(t.wrapperType!=="collection"||t.artistId!==id||!isApple(t.collectionViewUrl)||!t.collectionName||!t.artworkUrl100)continue
    const title=t.collectionName.replace(/ - (single|ep)$/i,"")
    const o=titles.get(norm(title))
    const s:Song={url:o?.url||t.collectionViewUrl,cover:o?.cover||t.artworkUrl100.replace("100x100bb","400x400bb"),artist:t.artistName,
      title:o?.title||title,alt:o?.alt,apple:t.collectionViewUrl,date:t.releaseDate?.slice(0,10),count:t.trackCount,genre:t.primaryGenreName,kind:kindOf(t.collectionName)}
    if(!validSong(s))continue
    if(o)matches++
    rows.set(s.url,s)
  }
  if(!matches)return official
  return byRelease([...rows.values()])
}
export function biography(html:string){
  const field=(k:string)=>clean(html.match(new RegExp("<dt>"+k+"</dt>\\s*<dd>([\\s\\S]*?)</dd>","i"))?.[1]||"")
  const social=html.match(/<ul\b[^>]*class=["'][^"']*\bt_sns\b[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i)?.[1]||""
  const channel=social.match(/href=["']https:\/\/(?:www\.)?youtube\.com\/channel\/(UC[\w-]{22})(?=[?"'\/#])/i)?.[1]
  const twitter=social.match(/href=["']https:\/\/(?:www\.)?(?:x|twitter)\.com\/(\w{1,15})(?=[?"'\/#])/i)?.[1]
  return {channel,twitter,unit:field("Unit").replace(/\s*\n\s*/g," · "),debut:field("Debut"),fans:field("Fan Name")}
}
export function album(raw:string,ref:Ref){
  const tracks:Track[]=[]
  const meta:Partial<Info>={}
  for(const t of JSON.parse(raw).results){
    if(String(t.collectionId)!==ref.id)continue
    if(t.wrapperType==="collection")Object.assign(meta,{genre:t.primaryGenreName,rights:t.copyright,kind:kindOf(t.collectionName||""),artist:t.artistName,date:t.releaseDate?.slice(0,10)})
    if(t.kind==="song"&&t.trackName){
      tracks.push({name:t.trackName,artist:t.artistName,duration:t.trackTimeMillis})
    }
  }
  return {meta,tracks}
}

export function playerURI(url:string){
  if(/^https:\/\/music\.apple\.com\/(?:[a-z]{2}\/)?(?:album|song|artist|playlist|music-video)\//i.test(url))
    return url.replace(/^https:/i,"music:")
  const m=url.match(/^https:\/\/open\.spotify\.com\/(?:intl-[\w-]+\/)?(?:embed\/)?(album|track|artist|playlist|episode|show)\/([a-zA-Z0-9]{22})(?:[/?#]|$)/)
  return m?"spotify:"+m[1]+":"+m[2]:undefined
}

export async function openPlayer(url:string,launch:(target:string)=>Promise<boolean>){
  const native=playerURI(url)
  if(native)try{if(await launch(native))return true}catch{}
  if(!native&&!icons.some(([name])=>directPlatform(name,url)))return false
  try{return await launch(url)}catch{return false}
}
