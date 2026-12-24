// Keep only links to individual YouTube videos from the uploader's description.
export type Ref={id:string,title:string,seconds:number,explicit:boolean}
export type Entry={id:string,title:string,author:string,refs:Ref[],at:number}
const sourceMark=/片源|來源|来源|出處|出处|原直播|原片|原影片|原视频|原視頻|原配信|配信元|元配信|元動画|本篇|精[華华][來来]自|本家|(?:^|\W)(?:source|original)(?:s| stream| video)?\b/i
const otherMark=/素材|片尾|片頭|片头|結尾|结尾|背景音|封面|縮圖|缩图|相關影片|相关视频|推薦影片|推荐视频|延伸閱讀|前一集|上一集|(?:^|\W)(?:bgm|music credits|outro|thumbnail|credits|ending|tags|vtuber|playlist)\b/i
const videoRE=/https?:\/\/(?:(?:(?:www|m|music)\.)?youtube\.com\/(?:watch\?(?:[\w.%+-]+=[^&\s]*&)*v=|live\/|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})(?![\w-])([?&#][^\s<>"']*)?/gi
function offset(query:string) {
  const s=query.match(/[?&#](?:t|start|time_continue)=([0-9hms:]+)/i)?.[1]?.toLowerCase()
  if (!s) return 0
  if(/^\d{1,3}(:\d\d){1,2}$/.test(s))return s.split(":").reduce((n,v)=>n*60+Number(v),0)
  const m=s.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/)
  return m?Number(m[1]||0)*3600+Number(m[2]||0)*60+Number(m[3]||0):0
}
export function refsFrom(text:string,self:string):Ref[]{
  const refs=new Map<string,Ref>()
  let section=0,prev=""
  for(const raw of text.split(/\r?\n/)){
    const line=raw.trim()
    if(!line)continue
    const label=line.replace(/https?:\/\/\S+/gi,"").trim()
    const heading=label.length<70&&!/^[【\[]/.test(label)
    if(heading && sourceMark.test(label)){section=1;prev=""}
    else if(heading && otherMark.test(label) || /youtube\.com\/(?:@|channel\/)/i.test(line)){section=-1;prev=""}
    if(section<0)continue
    const found=[...line.matchAll(videoRE)]
    for(const [,id,query] of found){
      if(id===self)continue
      const seconds=offset(query||"")
      const prior=refs.get(id)
      if(prior && (prior.explicit||!section)){
        if(!prior.seconds && seconds)prior.seconds=seconds
        continue
      }
      refs.set(id,{id,title:(label && !sourceMark.test(label)?label:prev).slice(0,180),seconds,explicit:section===1})
    }
    if(found.length)prev=""
    else if(!heading||!sourceMark.test(label))prev=label
  }
  const list=[...refs.values()]
  return (list.some(r=>r.explicit)?list.filter(r=>r.explicit):list).slice(0,16)
}
function xmlText(s:string){
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/&#(x[\da-fA-F]+|\d+);/g,(_,v:string)=>{
    const n=v.startsWith("x")?parseInt(v.slice(1),16):Number(v)
    return n<=0x10ffff?String.fromCodePoint(n):""
  }).replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&amp;/g,"&")
}
export function feedEntries(xml:string,author:string):Entry[]{
  const rows:Entry[]=[]
  for(const [,body] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)){
    const id=body.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/)?.[1]
    const desc=body.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1]
    if(!id||!desc)continue
    const title=xmlText(body.match(/<title>([\s\S]*?)<\/title>/)?.[1]||id)
    rows.push({id,title,author,refs:refsFrom(xmlText(desc),id),at:Date.now()})
  }
  return rows
}
export function readDescription(html:string,id:string){
  const marker=html.indexOf('"videoDetails":')
  if(marker<0)throw Error("无法读取视频简介")
  const part=html.slice(marker,marker+130000)
  if(part.match(/"videoId"\s*:\s*"([\w-]{11})"/)?.[1]!==id)throw Error("视频 ID 不匹配")
  const raw=part.match(/"shortDescription"\s*:\s*("(?:[^"\\]|\\.)*")/)?.[1]
  if(!raw)throw Error("未提供视频简介")
  return JSON.parse(raw) as string
}
export function reverse(entries:Entry[],source:string){
  return entries.filter(e=>e.refs.some(r=>r.id===source && r.explicit))
}

// The API supplies the edges. Only reuse an uploader's time code when that
// same video ID appears on the edge, never by title or by channel.
export type LinkedVideo={isLive?:boolean,channel?:string,avatar?:string,date?:string,id:string,title:string,author:string,clip:boolean,kind?:"stream"|"video"|"replay"|"clip",seconds?:number,uncertain?:boolean,lang?:string}
type Relative={published_at?:string,available_at?:string,id?:unknown,type?:string,status?:string,title?:unknown,channel?:{name?:string,id?:string,photo?:string},lang?:string,start_actual?:string}
export type VideoLinks={id?:string,sources?:Relative[],clips?:Relative[],description?:string}
export function holodexLinks(item:LinkedVideo,detail:VideoLinks):LinkedVideo[]{
  if(detail.id!==item.id)throw Error("视频编号不匹配")
  const raw=item.clip?detail.sources:detail.clips
  if(!Array.isArray(raw))return []
  const times=new Map((item.clip&&typeof detail.description==="string"?refsFrom(detail.description,item.id):[]).map(r=>[r.id,r.seconds]))
  const seen=new Set<string>()
  const links:LinkedVideo[]=[]
  for(const v of raw){
    if(!v||typeof v.id!=="string"||!/^[\w-]{11}$/.test(v.id)||v.id===item.id||seen.has(v.id))continue
    if(v.type!==(item.clip?"stream":"clip")||typeof v.title!=="string"||!v.title.trim()||v.status==="missing")continue
    seen.add(v.id)
    links.push({...(v.channel?.id?{channel:v.channel.id,avatar:v.channel.photo}:{}),date:v.published_at||v.available_at,id:v.id,title:v.title,author:v.channel?.name||"",clip:!item.clip,lang:v.lang,
      isLive:v.status==="live",
      kind:item.clip?(v.status==="live"||v.status==="upcoming"?"stream":v.start_actual?"replay":"video"):"clip",
      seconds:times.get(v.id)||undefined})
  }
  return links
}

export function orderedLinks(rows:LinkedVideo[],oldest:boolean){
  const time=(v:LinkedVideo)=>Date.parse(v.date||"")||0
  return rows.slice().sort((a,b)=>{
    const x=time(a),y=time(b)
    if(!x||!y)return Number(!!y)-Number(!!x)
    return oldest?x-y:y-x
  })
}
