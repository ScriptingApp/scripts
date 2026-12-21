import type {Content} from "./types"

export type Shelf="回放"|"视频"|"烤肉"
export const shelves:Shelf[]=["回放","视频","烤肉"]
export function isShelf(s:string):s is Shelf{return shelves.some(x=>x===s)}
export const yt="https://www.youtube.com"
const ageUnits:Record<string,string>={s:"秒",m:"分钟",h:"小时",d:"天",w:"周",mo:"个月",y:"年"}
function localAge(value:string){
  return value.replace(/^Streamed /i,"").replace(/^(\d+)(mo|[smhdwy]) ago$/,(_,n,u)=>n+ageUnits[u]+"前")
}
export class EmptyChannel extends Error {
  constructor(public channelID:string){super("频道未列出视频")}
}
export function parseMedia(html:string,kind:Shelf,channel:string,member="",ownerID=""):Content[]{
  const marker=/(?:var ytInitialData|window\["ytInitialData"\])\s*=\s*/.exec(html)
  if(!marker) throw Error("YouTube 暂未返回视频列表")
  const start=marker.index+marker[0].length
  const end=html.indexOf("</script>",start)
  if(end<0) throw Error("页面不完整")
  const d=JSON.parse(html.slice(start,end).trim().replace(/;$/,""))
  const info=d.metadata?.channelMetadataRenderer
  const rows:Content[]=[]
  function add(id:string,title:string,duration:string,author:string,avatar:string,when:string,views:string,url:string){
    if(!/^[\w-]{11}$/.test(id)||!title||!/^(\d+:){1,2}\d\d$/.test(duration))return
    if(rows.some(v=>v.id===id))return
    rows.push({id,title,duration,type:kind==="回放"?"replay":kind==="烤肉"?"clip":"video",
      url:yt+"/watch?v="+id,talent:author,thumbnail:"https://i.ytimg.com/vi/"+id+"/mqdefault.jpg",
      avatar:avatar||"",publishedAt:localAge(when||""),viewCount:views||"",channel:url})
  }
  if(channel.includes("/results?")){
    const sections=d.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents
    if(!sections)throw Error("无法读取搜索结果")
    for(const section of sections)for(const row of section.itemSectionRenderer?.contents||[]){
      const v=row.videoRenderer
      if(!v)continue
      const title=v.title?.runs?.[0]?.text||""
      const owner=v.ownerText?.runs?.[0]
      if(!ownerID&&!/烤肉|中文|中譯|中译|繁中|繁體|精華|精华|翻譯|翻译|中字|字幕組|字幕组/.test(title+" "+owner?.text))continue
      const id=owner?.navigationEndpoint?.browseEndpoint?.browseId
      if(ownerID&&ownerID!==id)continue
      add(v.videoId,title,v.lengthText?.simpleText,member||owner?.text||"中文字幕",v.channelThumbnailSupportedRenderers?.channelThumbnailWithLinkRenderer?.thumbnail?.thumbnails?.[0]?.url,v.publishedTimeText?.simpleText,v.shortViewCountText?.simpleText,id?yt+"/channel/"+id:"")
    }
  }else{
    const tab=d.contents?.twoColumnBrowseResultsRenderer?.tabs?.find((t:any)=>t.tabRenderer?.selected)?.tabRenderer
    const grid=tab?.content?.richGridRenderer?.contents
    const path=tab?.endpoint?.commandMetadata?.webCommandMetadata?.url
    if(path&&!path.split("?")[0].endsWith(kind==="回放"?"/streams":"/videos"))return []
    if(!grid&&kind==="视频"&&tab?.content?.sectionListRenderer?.contents?.some((r:any)=>r.channelOwnerEmptyStateRenderer)&&/^UC[\w-]{22}$/.test(info?.externalId))throw new EmptyChannel(info.externalId)
    if(!grid)throw Error("该频道没有可读取的视频列表")
    const author=member||info?.title||"hololive"
    const avatar=info?.avatar?.thumbnails?.[0]?.url
    for(const row of grid){
      const card=row.richItemRenderer?.content
      const m=card?.lockupViewModel
      if(m){
        const meta=m.metadata?.lockupMetadataViewModel
        const parts=meta?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts||[]
        const overlay=m.contentImage?.thumbnailViewModel?.overlays||[]
        const badge=overlay.flatMap((x:any)=>x.thumbnailBottomOverlayViewModel?.badges||[]).map((b:any)=>b.thumbnailBadgeViewModel?.text).find((s:string)=>/^\d+:/.test(s))
        add(m.contentId,meta?.title?.content,badge,author,avatar,parts[1]?.text?.content,parts[0]?.text?.content,channel)
      }else if(card?.videoRenderer){
        const v=card.videoRenderer
        add(v.videoId,v.title?.runs?.[0]?.text,v.lengthText?.simpleText,author,avatar,v.publishedTimeText?.simpleText,v.shortViewCountText?.simpleText,channel)
      }
    }
  }
  return rows
}

export function featuredNames(names:string[],round:number){
  const pool=[...new Set(names)].filter(Boolean).sort()
  if(!pool.length)return []
  const start=round*5%pool.length
  return [...pool.slice(start),...pool.slice(0,start)].slice(0,5)
}
export function interleave(lists:Content[][]){
  const seen=new Map<string,Content>()
  for(let i=0;i<Math.max(0,...lists.map(l=>l.length));i++){
    for(const list of lists){
      const v=list[i]
      if(v&&!seen.has(v.id))seen.set(v.id,v)
    }
  }
  return [...seen.values()]
}
