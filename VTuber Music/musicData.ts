import {orgKey,getOrg,orgs} from "./org"
import {dex,dexKey,musicPath,reason} from "./dexClient"
import {type ArtistKind,type Singer,validCut,artists,cuts,discovery,sequence,sequences,singerOK,videoOK,unique,type SongCut,type MusicGroup,type Sequence,type Discovery} from "./musicModel"

export const cacheMinutes=10
const prefix="dex_public_v3_"
type Cached<T>={at:number,value:T,format?:number}
const maxEntries=18, maxAge=7*86400000
const memory=new Map<string,Cached<unknown>>()
function remember<T>(id:string,item:Cached<T>){
  memory.delete(id)
  memory.set(id,item)
  if(memory.size>maxEntries+1)memory.delete(memory.keys().next().value!)
}
function validCache(id:string,value:any){
  if(!value)return false
  const tracks=(rows:SongCut[])=>Array.isArray(rows)&&rows.every(validCut)
  if(id.startsWith("hot_"))return tracks(value)
  if(id.startsWith("latest_")||id.startsWith("list_")||id.includes("::list_"))return tracks(value.tracks)
  return tracks(value.hot)&&Array.isArray(value.artists)&&value.artists.every((a:any)=>singerOK(a?.id))&&
    ["live","mix","community","radio"].every(k=>Array.isArray(value[k])&&value[k].every((s:any)=>s?.id&&tracks(s.tracks)))
}
export function cache<T>(id:string):Cached<T>|undefined{
  try{
    const item=(memory.get(id) as Cached<T>|undefined)??Storage.get<Cached<T>>(prefix+id)
    if(!item||item.format!==5||!Number.isFinite(item.at)||item.at>Date.now()||Date.now()-item.at>maxAge||!validCache(id,item.value))return
    remember(id,item)
    return item
  }catch{return}
}
function save<T>(id:string,value:T){
  const item={at:Date.now(),format:5,value}
  remember(id,item)
  try{
    if(id!=="home"&&!id.endsWith("::home")){
      const index=prefix+"pages"
      const saved=Storage.get<string[]>(index)
      const keys=[id,...(Array.isArray(saved)?saved:[]).filter(k=>typeof k==="string"&&k!==id)]
      for(const old of keys.slice(maxEntries)){
        if(old.startsWith("hot_")||orgs.some(org=>old.startsWith(orgKey("list_",org)))||old.startsWith("latest_")||singerOK(old))Storage.remove(prefix+old)
        memory.delete(old)
      }
      if(!Storage.set(index,keys.slice(0,maxEntries)))return
    }
    Storage.set(prefix+id,item)
  }catch{/* Quota or device storage unavailable. Keep the memory copy. */}
}
function fresh(item?:Cached<unknown>){
  return !!item&&Date.now()-item.at<cacheMinutes*60000
}
export function homeFresh(){return fresh(cache<Discovery>(orgKey("home")))}
// A channel's popularity list is shared by the artist and discovery screens.
export function cachedHot(channel:string){
  return cache<ReturnType<typeof cuts>>("hot_"+channel)?.value??cache<Discovery>(channel)?.value.hot
}
export async function hotSongs(channel?:string,force=false){
  if(channel&&!singerOK(channel))throw Error("无效频道")
  const key="hot_"+(channel||orgKey("org"))
  if(channel&&!force){
    const hit=cache<ReturnType<typeof cuts>>(key)
    if(hit&&fresh(hit))return hit.value
    const page=cache<Discovery>(channel)
    if(page&&fresh(page)&&page.value.hot.length)return page.value.hot
  }
  const rows=await dex<unknown>("songs/hot?"+(channel?"channel_id="+channel:"org="+encodeURIComponent(getOrg())))
  if(!Array.isArray(rows))throw Error("热门歌曲格式异常")
  const value=unique(cuts(rows))
  if(channel&&value.length)save(key,value)
  return value
}
export async function musicHome(force=false,channel?:string,ready?:(d:Discovery)=>void){
  if(channel&&!singerOK(channel))throw Error("无效频道")
  const org=getOrg(),id=channel||orgKey("home")
  const hit=cache<Discovery>(id)
  if(!force&&hit&&fresh(hit))return hit.value
  const prior=hit?.value
  let received:Discovery|undefined,hot=prior?.hot||[]
  const publish=()=>{
    if(!channel&&org!==getOrg())return
    const base=received||prior||discovery(undefined)
    if(received||hot.length)ready?.({...base,hot})
  }
  const [a,b]=await Promise.allSettled([
    dex<any>(channel?"musicdex/discovery/channel/"+channel+"/":musicPath()).then(raw=>{
      if(!channel&&org!==getOrg())throw Error("团体已切换")
      const first=discovery(raw)
      if(first.live.length||first.mix.length||first.community.length||first.radio.length||first.artists.length)
        {received=first;publish()}
      return first
    }),
    hotSongs(channel,force).then(songs=>{
      if(songs.length){hot=songs;publish()}
      return songs
    })
  ])
  if(!channel&&org!==getOrg())throw Error("团体已切换")
  if(a.status==="rejected"&&!hot.length)throw a.reason
  if(!received&&!hot.length)throw Error("empty")
  const data={...(received||prior||(a.status==="fulfilled"?a.value:discovery(undefined))),hot}
  // A failed section may still be displayed from cache, but must not renew it.
  if(received&&b.status==="fulfilled"&&(b.value.length||!prior?.hot.length))save(id,data)
  return data
}
const listKey=(s:Sequence)=>orgKey("list_")+s.kind+"_"+encodeURIComponent(s.id)
export function cachedSequence(s:Sequence){
  if(!s.id||s.kind==="radio"||s.tracks.length)return
  return cache<Sequence>(listKey(s))?.value
}
export async function readSequence(s:Sequence,force=false){
  if(!force&&s.tracks.length)return s
  if(!s.id||/[/?#\\\r\n]/.test(s.id))throw Error("无效歌单")
  const key=listKey(s)
  if(!force&&s.kind!=="radio"){
    const hit=cache<Sequence>(key)
    if(hit&&fresh(hit))return hit.value
  }
  const path="musicdex/"+(s.kind==="radio"?"radio":"playlist")+"/"+encodeURIComponent(s.id)
  const data=await dex<any>(path)
  if(!s.id.startsWith(":")&&data?.id!==s.id&&s.kind!=="radio")throw Error("歌单编号不一致")
  const detail=sequence(data)
  if(!detail?.tracks.length)throw Error("empty")
  const result={...s,tracks:detail.tracks,art:s.art||detail.art}
  if(s.kind!=="radio"&&result.tracks.length<=300)save(key,result)
  return result
}
export async function moreLists(group:MusicGroup,offset=0){
  const kind={mix:"sgp",radio:"radio",community:"ugp"}[group]
  const res=await dex<any>(musicPath()+"playlists?type="+kind+"&offset="+offset)
  if(!Array.isArray(res.items))throw Error("歌单分页格式异常")
  return {list:sequences(res.items),next:offset+res.items.length,more:res.items.length>0&&(res.total==null||offset+res.items.length<Number(res.total))}
}
export async function moreChannels(offset=0){
  const data=await dex<any[]>("channels?org="+encodeURIComponent(getOrg())+"&type=vtuber&limit=100&sort=suborg&offset="+offset)
  if(!Array.isArray(data))throw Error("频道分页格式异常")
  return {list:artists(data),next:offset+data.length,more:data.length===100}
}
export function cachedLatest(channel?:string){
  return cache<ReturnType<typeof pageResult>>("latest_"+(channel||orgKey("org")))?.value
}
export async function latest(opts:{channel?:string,video?:string,offset?:number}={}){
  const {channel,video,offset=0}=opts
  if(channel&&!singerOK(channel)||video&&!videoOK(video))throw Error("无效编号")
  const id="latest_"+(channel||video||orgKey("org"))
  if(!offset){
    const hit=cache<ReturnType<typeof pageResult>>(id)
    if(hit&&fresh(hit))return hit.value
  }
  const page=await dex<any>("songs/latest",{body:{...(channel?{channel_id:channel}:video?{video_id:video}:{org:getOrg()}),limit:40,offset,paginated:true}})
  if(!Array.isArray(page.items))throw Error("曲目分页格式异常")
  const result=pageResult(cuts(page.items),offset,page.items.length,Number(page.total))
  if(!offset&&result.tracks.length)save(id,result)
  return result
}
export type SongOrder="最新发布"|"最早发布"|"相关度"
export type Cursor={offset:number,edge?:string}
function pageResult(tracks:ReturnType<typeof cuts>,offset:number,count:number,total:number,edge?:string){
  const exact=Number.isSafeInteger(total)&&total>=offset+count?total:undefined
  return {tracks:unique(tracks),total:edge?undefined:exact,more:count>0&&(exact===undefined||offset+count<exact),next:{offset:offset+count,edge} as Cursor}
}
export function searchBody(term:string,offset:number,mode:"全部"|"歌回"|"MV",channel?:string,order?:SongOrder,edge?:string){
  if(channel&&!singerOK(channel))throw Error("无效频道")
  const query=term.trim().slice(0,120)
  const filter:object[]=channel?[]:[{term:{org:getOrg()}}]
  if(mode!=="全部")filter.push({term:{is_mv:mode==="MV"}})
  if(channel)filter.push({term:{channel_id:channel}})
  const chronological=order?order!=="相关度":!query
  const asc=order==="最早发布"
  if(edge&&chronological)filter.push({range:{available_at:{[asc?"gte":"lte"]:edge}}})
  const match={multi_match:{query,fields:["general^2","general.ngram","general.romaji"],type:"most_fields",operator:"and"}}
  return '{"index":"songs_db"}\n'+JSON.stringify({size:30,from:offset,...(chronological?{sort:[{available_at:asc?"asc":"desc"}]}:{}),query:{bool:query?{must:[match],filter}:{filter}}})+"\n"
}
// Search terms stay in memory. The exact body includes mode, artist, sort and cursor.
const searches=new Map<string,Cached<ReturnType<typeof pageResult>>>()
const searchLimit=24
export function cachedSearch(term:string,offset:number,mode:"全部"|"歌回"|"MV",channel?:string,order?:SongOrder,edge?:string){
  const hit=searches.get(searchBody(term,offset,mode,channel,order,edge))
  return hit&&fresh(hit)?hit.value:undefined
}
export async function songSearch(term:string,offset=0,mode:"全部"|"歌回"|"MV"="全部",channel?:string,order?:SongOrder,edge?:string){
  const org=getOrg(),body=searchBody(term,offset,mode,channel,order,edge)
  const hit=searches.get(body)
  if(hit&&fresh(hit))return hit.value
  const res=await dex<any>("musicdex/elasticsearch/search",{body})
  const hits=res.responses?.[0]?.hits
  if(!Array.isArray(hits?.hits))throw Error("search")
  const rows=hits.hits.map((v:any)=>v?._source).filter((x:any)=>channel?x?.channel_id===channel:x?.org===org)
  const total=hits.total?.relation==="gte"?NaN:Number(hits.total?.value??hits.total)
  const result=pageResult(cuts(rows),offset,hits.hits.length,total,edge)
  // Restart a chronological window before the search service's 10k limit.
  // Several songs in one stream have the same date, so skip only consumed ties.
  if(result.more&&order&&order!=="相关度"&&result.next.offset>=9000){
    const last=hits.hits[hits.hits.length-1]?._source?.available_at
    if(typeof last==="string"&&Number.isFinite(Date.parse(last))&&last!==edge&&last!==hits.hits[0]?._source?.available_at){
      result.next={edge:last,offset:hits.hits.filter((h:any)=>h._source?.available_at===last).length}
    }
  }
  if(result.tracks.length){
    searches.delete(body)
    searches.set(body,{at:Date.now(),value:result})
    if(searches.size>searchLimit)searches.delete(searches.keys().next().value!)
  }
  return result
}
export function warning(error:unknown){
  if(!dexKey())return "请连接 Holodex"
  if(error instanceof Error&&error.message==="empty")return "暂无可播放的曲目"
  return reason(error)
}

// Both MV filters read the same ordered pages. Share outstanding requests
// when a user switches categories before a page arrives.
const artistPending=new Map<string,ReturnType<typeof songSearch>>()
export function artistPage(singer:Singer,kind:ArtistKind,cursor:Cursor){
  const mode=kind==="全部"?"全部":kind==="歌回"?"歌回":"MV"
  const {offset,edge}=cursor
  const key=JSON.stringify([singer.id,mode,offset,edge])
  const active=artistPending.get(key)
  if(active)return active
  const request=mode==="全部"?latest({channel:singer.id,offset}):songSearch("",offset,mode,singer.id,"最新发布",edge)
  const task=request.finally(()=>artistPending.delete(key))
  artistPending.set(key,task)
  return task
}
