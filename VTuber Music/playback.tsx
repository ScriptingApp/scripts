import {publicCache} from "./publicCache"
import {orgKey,getOrg} from "./org"
import {Button,HStack,Image,ProgressView,Text,VStack,useEffect,useState} from "scripting"
import {moreChannels,songSearch,warning} from "./musicData"
import {validCut,singerOK,photo,playable,unique,type Singer,type SongCut,type Sequence} from "./musicModel"

const normalize=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/[\s·・.‐’'\-]/g,"")
let directory:Singer[]|undefined,loading:Promise<Singer[]>|undefined
let owner="",updated=0,revision=0
export async function channels(){
  const org=getOrg(),directoryKey=orgKey("dex_artist_directory_v1")
  if(owner!==org){owner=org;directory=undefined;loading=undefined}
  if(directory&&Date.now()>=updated&&Date.now()-updated<86400000)return directory
  if(loading)return loading
  const saved=Storage.get<{at:number,list:Singer[]}>(directoryKey)
  const fallback=Array.isArray(saved?.list)&&saved.list.every(s=>s&&singerOK(s.id)&&typeof s.name==="string")?saved:undefined
  if(fallback?.list.length&&Date.now()>=fallback.at&&Date.now()-fallback.at<86400000){
    updated=fallback.at
    return directory=fallback.list
  }
  const ticket=++revision
  const request=(async()=>{
    const rows=new Map<string,Singer>()
    for(let offset=0;offset<2000;offset+=100){
      const page=await moreChannels(offset)
      if(org!==getOrg()||owner!==org||ticket!==revision)return []
      const before=rows.size
      for(const singer of page.list)rows.set(singer.id,singer)
      if(!page.more)break
      if(rows.size===before)throw Error("频道分页未推进")
    }
    const result=[...rows.values()]
    if(result.length){
      directory=result
      updated=Date.now()
      try{Storage.set(directoryKey,{at:updated,list:result})}catch{}
    }
    return result
  })().catch(error=>{
    if(ticket!==revision||owner!==org||org!==getOrg())return []
    if(fallback?.list.length&&Date.now()>=fallback.at&&Date.now()-fallback.at<7*86400000)return fallback.list
    throw error
  })
  loading=request
  try{return await request}finally{if(loading===request)loading=undefined}
}
export function matchSinger(people:Singer[],names:string[]){
  const wanted=new Set(names.map(normalize).filter(Boolean))
  const found=people.filter(p=>[p.alias,p.name,p.name.split(/\s+(?:Ch\.?|Channel)\b/i)[0]].some(n=>wanted.has(normalize(n||""))))
  return found.length===1?found[0]:undefined
}
// A title, original_artist or iTunes link alone never proves who sings this cut.
function titleKeys(title:string){
  // Musicdex often appends a translated title. Keep literal slashes (AC/DC)
  // and preserve qualifiers such as "Live", "Remix" or "Instrumental".
  const parts=title.normalize("NFKC").split(/\s+\/\s+/)
  if(parts.length!==2||parts.some(t=>/\b(?:remix|instrumental|acoustic|live|ver|version|cover|karaoke|off vocal)\b|カラオケ|アレンジ/i.test(t)))return [normalize(title)]
  return [title,...parts].map(normalize).filter(Boolean)
}
export function samePerformance(cuts:SongCut[],who:Singer|undefined,titles:string[]){
  if(!who)return []
  const wanted=new Set(titles.flatMap(titleKeys).filter(Boolean))
  return cuts.filter(c=>c.channel===who.id&&titleKeys(c.title).some(name=>wanted.has(name)))
}
const resolved=publicCache<SongCut[]>("resolved",48,rows=>Array.isArray(rows)&&rows.length>0&&rows.length<=20&&
  rows.every(row=>validCut(row)&&typeof row.mv==="boolean"&&singerOK(row.channel)&&typeof row.art==="string"),86400000)
const pending=new Map<string,Promise<SongCut[]>>()
export async function resolveTrack(title:string,artist:string,alias="",alt="",karaokeOnly=false){
  const singer=matchSinger(await channels(),[artist,alias])
  if(!singer)return []
  const key=JSON.stringify([singer.id,normalize(title),normalize(alt),karaokeOnly])
  const hit=resolved.get(key)
  const saved=samePerformance(hit?.value??[],singer,[title,alt]).filter(row=>!karaokeOnly||!row.mv)
  if(hit&&saved?.length&&Date.now()-hit.at<600000)return saved
  const active=pending.get(key)
  if(active)return active
  async function lookup(who:Singer){
    const titles=[title,alt].filter(Boolean)
    const matches:SongCut[]=[]
    for(const mode of ["MV","歌回"] as const){
      if(karaokeOnly&&mode==="MV")continue
      for(const term of new Set(titles)){
        const found=await songSearch(term,0,mode,who.id)
        const rows=samePerformance(found.tracks,who,titles).filter(t=>t.mv===(mode==="MV"))
        if(rows.length){matches.push(...rows);break}
      }
      if(matches.length)break
    }
    const tracks=unique(matches)
    if(tracks.length)resolved.put(key,tracks)
    return tracks
  }
  const job=lookup(singer).catch(e=>{if(saved?.length)return saved;throw e}).finally(()=>pending.delete(key))
  pending.set(key,job)
  return job
}
export function leadTrack(tracks:{name:string}[],title:string,kind?:string){
  if(!tracks.length)return kind==="专辑"||kind==="EP"?undefined:title
  if(tracks.length===1)return tracks[0].name
  if(kind!=="单曲")return
  // Extra instrumental / off-vocal tracks must not hide or replace the lead.
  return tracks.find(t=>normalize(t.name)===normalize(title))?.name
}
type EntryProps={artist:string,alias?:string,access:boolean,connect:()=>void,search:(value:string)=>void}
export function Performer({artist,alias,channel,access,connect,search,open,artistTracks,header}:EntryProps&{channel?:string,header:(s?:Singer)=>ReturnType<typeof Button>,artistTracks:(s:Singer)=>ReturnType<typeof Button>,open:(s:Singer)=>void}){
  const [busy,set]=useState(false)
  const [issue,tell]=useState("")
  const [matched,save]=useState<Singer>()
  const who=singerOK(channel)?{id:channel,name:artist,alias:alias||"",photo:photo(channel)}:matched
  useEffect(()=>{
    if(!access||singerOK(channel)){set(false);return}
    let active=true
    set(true);tell("");save(undefined)
    channels().then(list=>{if(active)save(matchSinger(list,[artist,alias||""]))})
      .catch(e=>{if(active)tell(warning(e))}).finally(()=>{if(active)set(false)})
    return ()=>{active=false}
  },[access,artist,alias,channel])
  return <VStack spacing={6}>
    {header(who)}
    {access&&who&&artistTracks(who)}
    <Button buttonStyle="plain" disabled={busy} action={()=>!access?connect():who?open(who):search(alias||artist)}>
    <HStack spacing={9} padding={{horizontal:18}} frame={{height:44}} background="rgba(0,0,0,0.06)" clipShape="capsule" contentShape="rect">
      {busy?<ProgressView/>:<Image systemName="waveform"/>}
      <Text font={15} fontWeight="semibold">{!access?"连接 Musicdex":busy?"正在查找演出":who?"艺人频道与歌单":issue||"在 Musicdex 搜索艺人"}</Text>
      <Image systemName="chevron.right" font={12}/>
    </HStack>
  </Button></VStack>
}
export function ReleasePlayer({width=368,destinations,title,alt,artist,alias,access,connect,play,search,choose}:EntryProps&{destinations:(song?:SongCut)=>ReturnType<typeof VStack>,width?:number,title:string,alt?:string,choose:(s:Sequence)=>void,play:(s:Sequence,i:number,replace?:boolean,mv?:boolean)=>void}){
  const [busy,wait]=useState(true),[songs,set]=useState<SongCut[]>([])
  const [error,fail]=useState(""),[round,retry]=useState(0)
  const [extras,update]=useState<SongCut[]>([])
  useEffect(()=>{
    if(!access||!title)return
    let active=true
    wait(true);fail("");set([]);update([])
    void resolveTrack(title,artist,alias,alt).then(rows=>{
      if(!active)return
      set(rows)
      if(rows[0]?.mv)void resolveTrack(title,artist,alias,alt,true).then(others=>{
        if(active)update(others)
      }).catch(()=>{})
    }).catch(e=>{if(active)fail(warning(e))}).finally(()=>{if(active)wait(false)})
    return ()=>{active=false}
  },[access,title,alt,artist,alias,round])
  const actionWidth=Math.min(320,width-40)
  const single=songs.length===1&&songs[0].mv?songs[0]:undefined
  return <VStack spacing={9} frame={{maxWidth:"infinity"}}>
    {single?<HStack spacing={10}>
      {[false,true].map(mv=><Button key={String(mv)} buttonStyle="plain" action={()=>play(playable(single.title,[single]),0,false,mv)}>
        <HStack spacing={8} frame={{width:(actionWidth-10)/2,height:48}} background={mv?"rgba(0,0,0,0.06)":"#D90825"} clipShape="capsule" foregroundStyle={mv?"label":"white"} contentShape="rect">
          <Image font={16} systemName={mv?"play.rectangle.fill":"play.fill"}/>
          <Text font={16} fontWeight="semibold" lineLimit={1}>{mv?"播放 MV":"播放歌曲"}</Text>
        </HStack>
      </Button>)}
    </HStack>:<Button buttonStyle="plain" disabled={access&&busy} action={()=>{
      if(!access){connect();return}
      if(error){retry(n=>n+1);return}
      if(songs.length===1){play(playable(title,songs),0);return}
      if(songs.length){choose({...playable(title,songs),caption:songs[0].mv?"选择演出版本":"歌回版本"});return}
      search(title)
    }}>
      <HStack spacing={9} frame={{width:actionWidth,height:48}} background="#D90825" clipShape="capsule" foregroundStyle="white" contentShape="rect">
        {access&&busy?<ProgressView/>:<Image font={17} systemName={error?"arrow.clockwise":"waveform"}/>}
        <Text font={16} lineLimit={1} minScaleFactor={.85} fontWeight="semibold">{!access?"连接 Musicdex":busy?"正在查找演出":error?"重新查找":songs.length===1?"播放歌回":songs.length?songs[0].mv?"选择演出版本":"查看歌回版本":"未匹配到本人版本 · 手动搜索"}</Text>
      </HStack>
    </Button>}
    {!!error&&<Text font={14} foregroundStyle="label">{error}</Text>}
    {access&&extras.length>0&&<Button buttonStyle="plain" action={()=>choose({...playable(title,extras),caption:"歌回版本"})}>
      <HStack spacing={6} frame={{width:actionWidth,height:44}} background="rgba(0,0,0,0.06)" clipShape="capsule" contentShape="rect"><Text font={14}>查看歌回版本</Text><Image systemName="chevron.right" font={12}/></HStack>
    </Button>}
    {destinations(access&&!busy&&!error&&songs.length===1?songs[0]:undefined)}
  </VStack>
}
