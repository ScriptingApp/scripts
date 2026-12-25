import {publicCache} from "./publicCache"
import {Picture} from "./picture"
import {ChannelArt} from "./channelArt"
import {memberTheme} from "./oshi"
import {GlassDock} from "./glassDock"
import {ZoomButton} from "./zoom"
import {MusicRank} from "./musicRank"
import {MusicTrend,cachedAudience,listeners} from "./musicTrend"
import {getOrg,isHolo} from "./org"
import {ChannelInfo} from "./channelInfo"
import {Artwork,musicRed as accent,playerBase,PlatformRow,useMusicBrowser,segmentWidth,dockWidth} from "./musicUI"
import {ReleasePlayer,Performer,leadTrack} from "./playback"
import {artistKey,thumbnail,annualID,sources,feed,parseChart,recommend,ordered,type Chart} from "./charts"
import {DragGesture,GeometryReader,Menu,Button,Divider,HStack,VStack,ZStack,Image,Text,ScrollView,LazyVStack,Spacer,TextField,ProgressView,RoundedRectangle,Navigation,Script,fetch,useState,useRef,useMemo,useEffect} from "scripting"
import {releaseLinks,byRelease,openPlayer,albumRef,lookup,album,biography,discography,library,candidate,searchArtist,validSong,roster,rosterURL,officialSong,type Member,catalogue,pageURL,release,services,type Song,type Info} from "./catalogue"

type Page={songs:Song[],next:boolean,page:number,at:number,bio?:ReturnType<typeof biography>}
const tabs=["主页","艺人","资料库","搜索"]
const icons=["house.fill","person.2.fill","square.stack.fill","magnifyingglass"]
const key=(k:string)=>"hm_v1_"+k
const stored=(k:string)=>Storage.get<Song[]>(key(k))||[]
const load=(k:string)=>stored(k).filter(validSong).map(s=>({...s,artist:s.artist.endsWith(" · 关联发行")?"":s.artist}))
function save(k:string,next:Song[]){
  Storage.set(key(k),next.concat(stored(k).filter(s=>!validSong(s))))
}
const profiles=new Map<string,Page>()
type Directory={items:Member[],at:number}
const validSongs=(songs:Song[])=>Array.isArray(songs)&&songs.length>0&&songs.length<=240&&
  songs.every(s=>s&&typeof s.title==="string"&&typeof s.artist==="string"&&typeof s.url==="string"&&typeof s.cover==="string"&&validSong(s))
const artistCache=publicCache<Page>("artist",10,p=>validSongs(p.songs)&&Number.isFinite(p.at)&&p.at>0&&p.at<=Date.now())
function profile(url:string){
  const current=profiles.get(url)
  if(current)return current
  const saved=artistCache.get(url)?.value
  if(saved)profiles.set(url,saved)
  return saved
}
const details=publicCache<Info>("release",36,d=>Array.isArray(d.tracks)&&d.tracks.length>0&&d.tracks.length<=120&&
  d.tracks.every(t=>t&&typeof t.name==="string")&&Array.isArray(d.links)&&d.links.every(l=>Array.isArray(l)&&
  typeof l[0]==="string"&&typeof l[1]==="string"&&/^https:\/\/(music\.apple\.com|open\.spotify\.com)\//.test(l[1])))
const fetchingDetails=new Map<string,Promise<Info>>()
const pending=new Map<string,Promise<string>>()
function get(url:string){
  const prev=pending.get(url)
  if(prev)return prev
  const job=fetch(url,{timeout:12}).then(async res=>{
    if(!res.ok)throw Error(String(res.status))
    return await res.text()
  }).finally(()=>pending.delete(url))
  pending.set(url,job)
  return job
}
const formatCount=(n:number)=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,",")
function useAudience(active:boolean){
  const [data,setData]=useState(cachedAudience)
  useEffect(()=>{
    if(!active)return
    let live=true
    listeners().then(v=>{if(live)setData(v)}).catch(()=>{})
    return ()=>{live=false}
  },[active])
  return data?.items
}

const artQueue=new Set<()=>Promise<void>>()
let running=0
function drainArt(){
  while(running<2&&artQueue.size){
    const job=artQueue.values().next().value!
    artQueue.delete(job)
    running++
    job().finally(()=>{running--;drainArt()})
  }
}
function ChartCover({url,cover}:{url:string,cover?:string}){
  const id=key("art_"+url.split("/").pop())
  const [image,setImage]=useState(()=>cover||Storage.get<string>(id)||"")
  useEffect(()=>{
    if(image||!url.startsWith("https://open.spotify.com/track/"))return
    let live=true
    const job=async()=>{
      try{
        const src=thumbnail(await get("https://open.spotify.com/oembed?url="+encodeURIComponent(url)))
        if(src){Storage.set(id,src);if(live)setImage(src)}
      }catch{}
    }
    artQueue.add(job);drainArt()
    return ()=>{live=false;artQueue.delete(job)}
  },[url])
  return <ZStack frame={{width:43,height:43}} background="rgba(128,128,128,0.12)" clipShape={{type:"rect",cornerRadius:7}}>
    <Image systemName="music.note" foregroundStyle="secondaryLabel"/>
    {!!image&&<Picture imageUrl={image} resizable scaleToFill frame={{width:43,height:43}}/>}
  </ZStack>
}
function time(ms:number){
  const sec=Math.round(ms/1000)
  return Math.floor(sec/60)+":"+String(sec%60).padStart(2,"0")
}
const join=(...xs:(string|undefined)[])=>xs.filter(Boolean).join("  ·  ")
function Art({song,size}:{song:Song,size:number}){
  const w=size
  return <ZStack frame={{width:w,height:size}} background="rgba(128,128,128,0.12)" clipShape={{type:"rect",cornerRadius:size>100?17:10,style:"continuous"}}>
    <Image systemName={"music.note"} foregroundStyle="secondaryLabel"/>
    <Artwork url={song.cover} w={w} h={size}/>
  </ZStack>
}
function Icon({name,label,tap,active=false}:{name:string,label:string,tap:()=>void,active?:boolean}){
  return <Button buttonStyle="plain" accessibilityLabel={label} action={tap}>
    <ZStack frame={{width:44,height:44}} contentShape="rect">
      <RoundedRectangle cornerRadius={22} fill="#888888" opacity={0.085} frame={{width:44,height:44}}/>
      <Image systemName={name} font={18} foregroundStyle={active?accent:"label"}/>
    </ZStack>
  </Button>
}
let fallbackMembers:Member[]|undefined
async function releaseMembers(){
  if(!fallbackMembers)fallbackMembers=roster(await get(rosterURL))
  return fallbackMembers
}
const artistPages=publicCache<Song[]>("catalogue",12,validSongs)
async function artistReleases(person:Member){
  if(!/^https:\/\/hololive\.hololivepro\.com\/en\/talents\/[\w-]+\/?$/.test(person.url))return []
  const cached=artistPages.get(person.url)
  if(cached&&Date.now()-cached.at<3600000)return cached.value
  try{
    const {songs}=catalogue(await get(person.url),person.name)
    if(!songs.length&&cached)return cached.value
    artistPages.put(person.url,songs)
    return songs
  }catch(e){if(cached)return cached.value;throw e}
}
async function retrieve(s:Song){
  const hit=details.get(s.url)
  if(hit&&Date.now()-hit.at<86400000)return hit.value
  const active=fetchingDetails.get(s.url)
  if(active)return active
  const job=readRelease(s).then(data=>{
    if(!data.tracks.length&&hit)return hit.value
    if(hit&&hit.value.links.length&&!data.links.length)return hit.value
    details.put(s.url,data)
    return data
  }).catch(e=>{if(hit)return hit.value;throw e}).finally(()=>fetchingDetails.delete(s.url))
  fetchingDetails.set(s.url,job)
  return job
}
async function readRelease(s:Song){
  const data:Info={date:s.date||"",hub:"",tracks:[],links:[]}
  if(officialSong(s)){
    try{Object.assign(data,release(await get(s.url)))}catch{if(!s.apple)throw Error()}
    if(data.hub)try{Object.assign(data,services(await get(data.hub)))}catch{}
  }
  if(!albumRef(data.links)&&s.apple)data.links=[["Apple Music",s.apple],...data.links.filter(l=>l[0]!=="Apple Music")]
  const ref=albumRef(data.links)
  if(ref)try{
    const a=album(await get(lookup(ref)),ref)
    const tracks=a.tracks.length?a.tracks:data.tracks
    Object.assign(data,{...a.meta,date:data.date||a.meta.date||"",artist:data.artist||a.meta.artist,tracks})
  }catch{if(!data.tracks.length)return data}
  return data
}

const dockItems=tabs.map((label,i)=>[label,icons[i]])
function MusicDock({w,tab,go}:{w:number,tab:number,go:(i:number)=>void}){
  return <VStack padding={{horizontal:12,bottom:8}}>
    <GlassDock width={dockWidth(w)} items={dockItems} tab={tab} select={go} accent={accent}/>
  </VStack>
}

import {OrgMenu} from "./orgMenu"
function App({width:w,height:h,top=0,bottom=0}:{width:number,height:number,top?:number,bottom?:number}){
  const chip=accent,chipText="#FFFFFF"
  const bg=playerBase,card="#F3F3F5"
  const dismiss=Navigation.useDismiss()
  const [tab,setTab]=useState(0)
  const [home,setHome]=useState<Page|undefined>(()=>{
    const p=Storage.get<Page>(key("0"))
    return p&&Number.isFinite(p.at)&&p.at<=Date.now()&&Array.isArray(p.songs)&&p.songs.every(s=>s&&officialSong(s))?p:undefined
  })
  const [directory,setDirectory]=useState<Directory|undefined>(()=>Storage.get<Directory>(key("directory"))??undefined)
  const [member,setMember]=useState<Member|undefined>()
  const [org,setOrg]=useState(getOrg())
  const stats=useAudience((isHolo()&&tab===1)||!!member)
  const [metric,setMetric]=useState<"all"|"rank"|"followers">("all")
  const [earliest,setEarliest]=useState(false)
  const [filter,setFilter]=useState("全部")
  const [,redraw]=useState(0)
  const [limit,setLimit]=useState(16)
  const [likes,setLikes]=useState(()=>load("likes"))
  const [recent,setRecent]=useState(()=>load("recent"))
  const [query,setQuery]=useState("")
  const [search,setSearch]=useState(false)
  const [selected,setSelected]=useState<Song|undefined>()
  const [info,setInfo]=useState<Info|undefined>()
  const [busy,setBusy]=useState(false)
  const [note,setNote]=useState("")
  const [linkFailure,setLinkFailure]=useState("")
  const [chartID,setChartID]=useState("")
  const [chart,setChart]=useState<Chart|undefined>()
  const [second,setSecond]=useState(false)
  const [count,setCount]=useState(10)
  const [reload,setReload]=useState(0)
  const [fetching,setFetching]=useState(false)
  const [chartError,setChartError]=useState("")
  const lastReload=useRef(0)
  function showChart(id:string){
    setChart(undefined);setSecond(false);setCount(20);setChartError("");setLinkFailure("");setChartID(id)
  }
  useEffect(()=>{
    if(!chartID)return
    let live=true
    const id=chartID,k=key("chart_"+id)
    const cached=Storage.get<Chart>(k)||undefined
    const force=lastReload.current!==reload
    lastReload.current=reload
    setChart(cached);setChartError("")
    if(!force&&cached&&Date.now()-cached.at<6*3600000){setFetching(false);return}
    setFetching(true)
    const members=id!==annualID?Promise.resolve([]):
      directory?.items.length&&Date.now()-directory.at<86400000?Promise.resolve(directory.items):get(rosterURL).then(roster)
    Promise.all([get(feed(id)),members]).then(([raw,people])=>{
      if(!live)return
      const value=parseChart(id,raw,people)
      setChart(value);Storage.set(k,value)
    }).catch(()=>{if(live)setChartError(cached?"更新失败，保留上次数据":"暂时无法获取榜单，请刷新重试")})
      .finally(()=>{if(live)setFetching(false)})
    return ()=>{live=false}
  },[chartID,reload])
  const [status,setStatus]=useState("")
  const [reading,setReading]=useState(false)
  const [artistPane,setArtistPane]=useState("歌曲")
  // Keep already visible rows in place while a richer catalogue arrives.
  const [snapshot,pin]=useState<{url:string,songs:Song[]}>()
  const [bio,setBio]=useState(false)
  const [stars,setStars]=useState<string[]>(()=>Storage.get<string[]>(key("stars"))||[])
  const [scope,setScope]=useState(false)
  const [searchMode,setSearchMode]=useState<"全部"|"歌回"|"MV">("全部")
  const prior=useRef({query,search,filter,earliest})
  const [history,setHistory]=useState<string[]>(()=>Storage.get<string[]>(key("queries"))||[])
  const [albumQuery,setAlbumQuery]=useState("")
  const [showFind,setShowFind]=useState(false)
  const [showMore,setShowMore]=useState(false)

  const seq=useRef(0),ticket=useRef(0)
  const browsing=(tab===1||tab===3)&&!member
  const page=member?profile(member.url):tab===0?home:undefined
  const list=member?page?.songs||[]:tab===2?(filter==="最近打开"?recent:likes):home?.songs||[]
  useEffect(()=>{
    if(!member||artistPane!=="作品"){if(snapshot)pin(undefined);return}
    if(list.length&&snapshot?.url!==member.url)pin({url:member.url,songs:list})
  },[member?.url,artistPane,page?.songs,snapshot])
  const q=query.trim().toLowerCase()
  const match=(s:Song)=>!q||[s.title,s.artist,s.alt].join(" ").toLowerCase().includes(q)
  function changeMember(m?:Member){
    setArtistPane("歌曲")
    if(m&&!member)prior.current={query,search,filter,earliest}
    seq.current++;setBusy(false);setNote("");setQuery(m?"":prior.current.query);setSearch(!m&&prior.current.search);setFilter(m?"全部":prior.current.filter);setMember(m);setEarliest(!m&&prior.current.earliest);setBio(false)
  }
  const liked=(s:Song)=>likes.some(v=>v.url===s.url)
  function heart(s:Song){
    const next=liked(s)?likes.filter(v=>v.url!==s.url):[s,...likes]
    setLikes(next);save("likes",next)
  }
  function remember(s:Song){
    const next=[s,...recent.filter(v=>v.url!==s.url)].slice(0,60)
    setRecent(next);save("recent",next)
  }
  async function refresh(more=false){
    if(!isHolo()&&!member)return
    if(tab===2&&!member)return
    const id=++seq.current
    setBusy(true);setNote("")
    try{
      if(browsing){
        const items=roster(await get(rosterURL))
        if(id!==seq.current)return
        const dir={items,at:Date.now()}
        setDirectory(dir);Storage.set(key("directory"),dir)
        return
      }
      const n=more?(home?.page||0)+1:1
      const html=await get(member?.url||pageURL(n))
      const result=catalogue(html,member?.name)
      if(id!==seq.current)return
      const all=new Map((more?page?.songs||[]:[]).map(s=>[s.url,s]))
      const old=all.size
      result.songs.forEach(s=>all.set(s.url,s))
      const next={songs:[...all.values()],at:Date.now(),page:n,next:result.next&&all.size>old}
      if(member){
        const bio=biography(html)
        if(!page){profiles.set(member.url,{...next,bio,at:0});redraw(id)}
        try{
          const [searchResult,jp]=await Promise.all([get(searchArtist(member.name)),get(member.url.replace("/en/","/")).catch(()=>"")])
          if(id!==seq.current)return
          if(jp)try{
            const localized=catalogue(jp.split("hololivepro.com/music/").join("hololivepro.com/en/music/"),member.name)
            const names=new Map(localized.songs.map(s=>[s.url,s.title]))
            next.songs=next.songs.map(s=>({...s,alt:names.get(s.url)}))
          }catch{}
          const artist=candidate(searchResult,member)
          if(artist)next.songs=discography(await get(library(artist)),artist,next.songs)
          if(id!==seq.current)return
          if(page?.songs.length&&!next.songs.length){setNote("已保留上次的作品");return}
          profiles.set(member.url,{...next,bio})
          artistCache.put(member.url,{...next,bio})
        }catch{
          if(id===seq.current){if(!page?.songs.length)profiles.set(member.url,{...next,bio,at:0});setNote(page?.songs.length?"曲库刷新失败，已保留原内容":"暂时只显示官网作品")}
        }
        return
      }
      setHome(next)
      if(!more)Storage.set(key("0"),next)
    }catch{if(id===seq.current)setNote(page?"刷新失败，已保留现有内容":"暂时无法获取官方列表")}
    finally{if(id===seq.current)setBusy(false)}
  }
  useEffect(()=>{
    if(browsing?(!directory||Date.now()-directory.at>86400000):(tab!==2||member)&&(!page||Date.now()-page.at>900000))void refresh()
    return ()=>{seq.current++}
  },[tab,member?.url,org])
  useEffect(()=>()=>{ticket.current++},[])
  function open(url:string){void Safari.openURL(url)}
  async function choose(s:Song){
    remember(s)
    const id=++ticket.current
    setSelected(s);setLinkFailure("");setStatus("");setShowFind(false);setShowMore(false);setAlbumQuery("")
    const cached=details.get(s.url)
    setInfo(cached?.value);setReading(!cached)
    try{
      const data=await retrieve(s)
      if(id!==ticket.current)return
      setInfo(data)
    }catch{if(id===ticket.current)setStatus("暂时无法加载，请重试")}
    finally{if(id===ticket.current)setReading(false)}
  }
  async function platform(url:string){
    setLinkFailure("")
    const id=ticket.current
    const ok=await openPlayer(url,target=>Safari.openURL(target))
    if(!ok&&id===ticket.current)setLinkFailure(url)
  }
  function back(){ticket.current++;setReading(false);setSelected(undefined);setStatus("")}
  function go(i:number){
    if(tab===i&&!member&&!selected&&!chartID)return
    setSearchMode("全部")
    setChartID("")
    back();seq.current++;setBusy(false);setNote("");setQuery("");setSearch(false);setMember(undefined);setTab(i);setFilter("全部");setScope(false)
  }
  const mystar=!!member&&stars.includes(member.url)
  function star(m:Member){
    const next=mystar?stars.filter(x=>x!==m.url):[m.url,...stars]
    setStars(next);Storage.set(key("stars"),next)
  }
  // Artist pages populate profiles in place. Invalidate the index on each visit.
  const searchingCatalogue=tab===3&&!member&&!scope&&searchMode==="全部"&&!!q
  const pool=useMemo(()=>searchingCatalogue
    ? [...new Map([...(home?.songs||[]),...recent,...likes,...[...profiles.values()].flatMap(p=>p.songs)].map(s=>[s.url,s])).values()]
    : [],[searchingCatalogue,home,recent,likes])
  function record(){
    if(!q||tab!==3||member)return
    const items=[query.trim(),...history.filter(x=>x!==query.trim())].slice(0,8)
    setHistory(items);Storage.set(key("queries"),items)
  }
  const wide=w>=650
  const light="rgba(20,20,23,0.72)"
  
  const bgInk="#101010"
  const controls=(name:string,label:string,action:()=>void,size=40,fill:import("scripting").Color="rgba(0,0,0,0.07)",color:import("scripting").Color="label",font=17)=>
    <Button buttonStyle="plain" accessibilityLabel={label} action={action}>
      <ZStack frame={{width:size,height:size}} contentShape="rect">
        <RoundedRectangle cornerRadius={size/2} frame={{width:size,height:size}} fill={fill}/>
        <Image systemName={name} font={font} fontWeight="semibold" foregroundStyle={color}/>
      </ZStack>
    </Button>
  function artwork(url:string,width:number,height:number,r=10){
    return <ZStack frame={{width,height}} clipShape={{type:"rect",cornerRadius:r,style:"continuous"}}><Artwork url={url} w={width} h={height}/></ZStack>
  }
  function backdrop(url:string){
    const full=h+top+bottom
    return <ZStack frame={{width:w,height:full}} clipped offset={{x:0,y:(bottom-top)/2}} allowsHitTesting={false}>
      <Picture imageUrl={url} resizable scaleToFill frame={{width:w,height:full}} clipped blur={55}/>
      <RoundedRectangle cornerRadius={0} fill={{colors:["rgba(255,255,255,0.72)","rgba(255,255,255,0.84)","rgba(255,255,255,0.97)"],startPoint:"top",endPoint:"bottom"}}/>
    </ZStack>
  }
  function credit(name:string,size=13,ink=false,alias="",onCover=false){
    if(!name)return null
    const tap=()=>{
      const person=directory?.items.find(m=>m.name===name||m.alias===name)
      if(!music.access){
        if(person&&!selected&&!chartID)changeMember(person)
        else music.setup()
        return
      }
      music.push({kind:"credit",credit:{artist:person?.name||name,performer:person?.alias||alias}})
    }
    return <Button buttonStyle="plain" accessibilityLabel={"查看艺人 "+name} action={tap}>
      <HStack spacing={4} frame={{minHeight:size>15?36:28}} contentShape="rect" foregroundStyle={onCover?"white":ink?light:"secondaryLabel"}>
        <Text font={size} lineLimit={size>15?2:1} minScaleFactor={.85}>{name}</Text>
        <Image systemName="chevron.right" font={size-3}/>
      </HStack>
    </Button>
  }
  function row(s:Song,ink=false){
    return <HStack key={s.url} spacing={4}>
      <ZoomButton start={music.zoom.start} layer="release" label={"打开作品 "+s.title} tap={()=>{record();void choose(s)}}><Art song={s} size={49}/></ZoomButton>
      <VStack spacing={0} alignment="leading" padding={{leading:8}} frame={{maxWidth:"infinity",minHeight:64,alignment:"leading"}}>
        <Button buttonStyle="plain" action={()=>{music.zoom.start("release");record();void choose(s)}}>
          <Text font={16} fontWeight="medium" foregroundStyle={ink?bgInk:"label"} lineLimit={1} frame={{maxWidth:"infinity",minHeight:30,alignment:"leading"}} contentShape="rect">{s.title}</Text>
        </Button>
        <HStack spacing={6}>
          {!member&&credit(s.artist,13,ink)}
          <Text font={12} foregroundStyle={ink?light:"secondaryLabel"} lineLimit={1}>{join(s.kind,s.date?.slice(0,4),s.count&&s.count>1?s.count+" 首":undefined)||"音乐作品"}</Text>
        </HStack>
      </VStack>
      {controls(liked(s)?"star.fill":"star","收藏 "+s.title,()=>heart(s),40,"rgba(0,0,0,0.0)",liked(s)?accent:ink?light:"secondaryLabel",16)}
    </HStack>
  }
  function shelf(title:string,songs:Song[],ink=false){
    if(!songs.length)return null
    const side=Math.min(188,Math.round(w*.41))
    return <VStack spacing={10} alignment="leading">
      <Text padding={{leading:18}} font={21} fontWeight="bold" foregroundStyle={ink?bgInk:"label"}>{title}</Text>
      <ScrollView axes="horizontal" scrollIndicator="hidden">
        <HStack spacing={12} padding={{horizontal:18}}>
          {songs.map(s=><VStack key={s.url} spacing={0} alignment="leading" frame={{width:side}}><ZoomButton start={music.zoom.start} layer="release" label={"打开专辑 "+s.title} tap={()=>void choose(s)}>
            <VStack alignment="leading" spacing={4} frame={{width:side}}>
              {artwork(s.cover,side,side)}
              <Text font={15} foregroundStyle={ink?bgInk:"label"} lineLimit={1}>{s.title}</Text>
            </VStack>
          </ZoomButton>
          {member?<Text font={13} foregroundStyle={ink?light:"secondaryLabel"} lineLimit={1}>{join(s.date?.slice(0,4),s.kind)}</Text>:credit(s.artist,13,ink)}
          </VStack>)}
        </HStack>
      </ScrollView>
    </VStack>
  }
  function heading(text:string,action?:()=>void){
    return <HStack padding={{horizontal:18,top:10}}><Text font={33} fontWeight="heavy" lineLimit={1} minScaleFactor={.8}>{text}</Text><Spacer/>
      {action&&(busy?<ProgressView/>:<Icon name="arrow.clockwise" label="刷新" tap={action}/>)}
      {!Device.isMac&&<Icon name="xmark" label="关闭" tap={()=>dismiss()}/>}
    </HStack>
  }
  function find(){
    return <HStack spacing={8} padding={{horizontal:12}} frame={{maxWidth:"infinity",height:42}} background={card} clipShape="capsule">
      <Image systemName="magnifyingglass" font={17}/>
      <TextField title="搜索" prompt={tab===1?"艺人姓名":"艺人、歌曲或专辑"} textFieldStyle="plain" value={query} onChanged={setQuery}/>
      {!!query&&controls("xmark.circle.fill","清空",()=>setQuery(""),32,"rgba(0,0,0,0.0)","secondaryLabel")}
    </HStack>
  }
  function person(m:Member,ranking?:{rank:number,score:number}){
    const size=ranking?40:52
    return <Button key={(ranking?metric:"plain")+"-"+m.url} buttonStyle="plain" action={()=>{record();changeMember(m)}}>
      <HStack spacing={ranking?6:12} frame={{maxWidth:"infinity",minHeight:65}} contentShape="rect">
        {ranking&&<Text monospacedDigit font={13} lineLimit={1} minScaleFactor={.75} fontWeight="bold" foregroundStyle={ranking.rank<=3?accent:"secondaryLabel"} frame={{width:26}}>{String(ranking.rank).padStart(2,"0")}</Text>}
        {artwork(m.avatar,size,size,size/2)}
        <VStack alignment="leading" spacing={3} frame={{maxWidth:"infinity",alignment:"leading"}}>
          <Text font={16} fontWeight="medium" lineLimit={1}>{m.alias||m.name}</Text>
          <Text font={13} lineLimit={1} foregroundStyle="secondaryLabel">{m.alias&&m.alias!==m.name?m.name:"艺人"}</Text>
        </VStack>
        {ranking?<Text monospacedDigit font={16} lineLimit={1} minScaleFactor={.76} fontWeight="bold" frame={{width:82,alignment:"trailing"}}>{formatCount(ranking.score)}</Text>:stars.includes(m.url)&&<Image systemName="star.fill" foregroundStyle={accent}/>}
        <Image systemName="chevron.right" font={13} foregroundStyle="secondaryLabel"/>
      </HStack>
    </Button>
  }
  function chartView(){
    const annual=chartID===annualID,pop=chartID.startsWith("pop_")
    const source=sources.find(src=>src.id===chartID)
    const rows=chart?(annual?chart.rows.filter(r=>r.album===second):pop?chart.rows:ordered(chart,second)):[]
    return <VStack spacing={16} alignment="leading">
      <HStack padding={{horizontal:18,top:10}}>
        <Icon name="chevron.left" label="返回" tap={returnOne}/>
        <Text font={23} fontWeight="bold" lineLimit={1}>{annual?"年度下载榜":pop?"Spotify 热门歌曲":"Spotify 播放榜"}</Text><Spacer/>
        {fetching?<ProgressView/>:<Icon name="arrow.clockwise" label="刷新榜单" tap={()=>setReload(n=>n+1)}/>}
      </HStack>
      <VStack spacing={10} alignment="leading" padding={{horizontal:18}}>
        <Text font={17} fontWeight="semibold">{annual?"hololive · 2026":source?.name||member?.alias||member?.name||""}</Text>
        {!pop&&<HStack spacing={0} padding={4} background={card} clipShape="capsule">
          {(annual?["单曲","专辑"]:["累计播放量","单日播放量"]).map((label,i)=><Button key={label} buttonStyle="plain" action={()=>{setSecond(i===1);setCount(20)}}>
            <HStack frame={{width:segmentWidth(w,2),height:36}} foregroundStyle={second===(i===1)?chipText:"label"} background={second===(i===1)?chip:card} clipShape="capsule" contentShape="rect">
              <Spacer/><Text font={14} fontWeight="semibold" foregroundStyle={second===(i===1)?chipText:"secondaryLabel"}>{label}</Text><Spacer/>
            </HStack>
          </Button>)}
        </HStack>}
        {!!chartError&&<Text foregroundStyle="secondaryLabel" font={13}>{chartError}</Text>}
        {!!linkFailure&&<Button title="跳转失败，重试" action={()=>void platform(linkFailure)}/>}
        {chart&&!rows.length&&<Text foregroundStyle="secondaryLabel">来源未提供单日数据</Text>}
        <LazyVStack spacing={0}>
          {rows.slice(0,count).map((r,i)=><VStack key={r.url} spacing={0}>
            <HStack spacing={0}>
              
                <HStack spacing={10} frame={{maxWidth:"infinity",minHeight:58}} contentShape="rect">
                  <Text font={17} lineLimit={1} minScaleFactor={.75} fontWeight="bold" foregroundStyle={(r.rank||i+1)<=3?accent:"secondaryLabel"} frame={{width:30}}>{r.rank||i+1}</Text>
                  <Button buttonStyle="plain" accessibilityLabel={(r.album?"搜索专辑 ":"播放 ")+r.title} action={()=>r.album?performances(r.title):playTrack(r.title,annual?r.artist||"":source?.artist||member?.name||r.artist||"")}><ChartCover key={r.url} url={r.url} cover={r.cover}/></Button>
                  <VStack spacing={3} alignment="leading" frame={{maxWidth:"infinity",alignment:"leading"}}>
                    <Button buttonStyle="plain" accessibilityLabel={(r.album?"搜索专辑 ":"播放 ")+r.title} action={()=>r.album?performances(r.title):playTrack(r.title,annual?r.artist||"":source?.artist||member?.name||r.artist||"")}><Text frame={{maxWidth:"infinity",minHeight:30,alignment:"leading"}} contentShape="rect" font={15} fontWeight="semibold" lineLimit={2} multilineTextAlignment="leading">{r.title}</Text></Button>
                    {!!r.artist&&credit(r.artist,12)}
                  </VStack>
                  {!annual&&!pop&&<Text font={14} lineLimit={1} minScaleFactor={.75} frame={{width:w<360?65:80,alignment:"trailing"}} fontWeight="semibold">{formatCount(second?r.daily!:r.total!)}</Text>}
                </HStack>
              <Button buttonStyle="plain" accessibilityLabel={"在 "+(annual?"mora":"Spotify")+" 打开 "+r.title} action={()=>annual?open(r.url):void platform(r.url)}>
                <Image systemName="arrow.up.right" font={14} foregroundStyle="secondaryLabel" frame={{width:44,height:48}} contentShape="rect"/>
              </Button>
            </HStack>
            <Divider padding={{leading:40}}/>
          </VStack>)}
        </LazyVStack>
        {count<rows.length&&<Button title="查看更多" action={()=>setCount(n=>n+20)}/>}
        <Button buttonStyle="plain" action={()=>pop?void platform("https://open.spotify.com/artist/"+chartID.slice(4)):open(feed(chartID))}>
          <Text font={13} foregroundStyle="secondaryLabel" padding={{vertical:10}}>{annual?"查看 mora 年度原榜 ↗":pop?"在 Spotify 打开艺人 ↗":"Kworb · "+(chart?.date||"原榜")+" ↗"}</Text>
        </Button>
      </VStack>
    </VStack>
  }
  async function findRelease(artist:string,titles:string[]){
    const norm=(s:string)=>s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g,"")
    const names=titles.map(norm).filter(Boolean)
    const people=directory?.items||await releaseMembers()
    const person=people.find(m=>[m.name,m.alias].some(n=>n&&norm(n)===norm(artist)))
    const match=(songs:Song[])=>songs.filter(s=>officialSong(s)&&s.kind!=="专辑"&&
      [s.title,s.alt].some(n=>n&&names.includes(norm(n))))
    let found=match((home?.songs||[]).filter(s=>s.artist&&[artist,person?.name,person?.alias].some(n=>n&&norm(n)===norm(s.artist))))
    if(!found.length&&person){
      const saved=profile(person.url)?.songs
      const songs=saved||await artistReleases(person)
      found=match(songs)
    }
    if(found.length!==1)return []
    const song=found[0]
    if(song.kind!=="单曲"&&song.count!==1)return []
    const info=await retrieve(song)
    if(!info.links.length||info.tracks.length>1||info.kind==="专辑"||info.kind==="EP")return []
    if(info.tracks.length===1&&!names.includes(norm(info.tracks[0].name))&&norm(info.tracks[0].name)!==norm(song.title))return []
    return info.links
  }
  const music=useMusicBrowser({width:w,height:h,top,bottom,enabled:true,findRelease})
  function artistName(name:string){
    const official=directory?.items.find(m=>m.name===name||m.alias===name)
    return official?.name||sources.find(s=>s.name===name)?.artist||name
  }
  function playTrack(title:string,artist:string,alt?:string){
    if(!music.access){music.setup();return}
    music.push({kind:"match",title,artist:artistName(artist),alias:artist,alt})
  }
  function performances(value:string){
    if(!music.access){music.setup();return}
    music.push({kind:"lookup",seed:value})
  }
  const picks=useMemo(()=>isHolo()?recommend(home?.songs||[],directory?.items||[],stars,recent):[],[org,home,directory,stars,recent])
  function discovery(){
    const songs=isHolo()?home?.songs||[]:[],size=Math.min(w-48,410),side=Math.floor(size*.43)
    const featured=new Set(picks.map(p=>p.s.url))
    const rest=songs.slice(0,12).filter(s=>!featured.has(s.url))
    
    const cardHeight=Math.max(side,146)
    return <VStack spacing={21} alignment="leading">
      <HStack spacing={5} padding={{horizontal:18,top:10}}>
        <Text font={30} lineLimit={1} minScaleFactor={.8} fontWeight="heavy">新发现</Text><Spacer/>
        <OrgMenu onChange={o=>{setOrg(o);setMetric("all");setQuery("");setScope(false);setSearchMode("全部");setBusy(false)}}/>
        <Menu buttonStyle="plain" accessibilityLabel="音乐选项" label={<Image systemName="ellipsis.circle" foregroundStyle={accent} font={21} frame={{width:44,height:44}} contentShape="rect"/>}>
          {music.access&&<Button title="最近更新" systemImage="clock" action={()=>music.push({kind:"lookup"})}/>}
          {music.access&&<Button title="歌回" systemImage="mic" action={()=>music.push({kind:"lookup",mode:"歌回"})}/>}
          {music.access&&<Button title="MV" systemImage="film" action={()=>music.push({kind:"lookup",mode:"MV"})}/>}
          {isHolo()&&<Button title="年度下载榜" systemImage="chart.bar.fill" action={()=>showChart(annualID)}/>}
          <Button title="刷新" systemImage="arrow.clockwise" action={()=>{void refresh();void music.refresh()}}/>
          <Button title="音乐数据源" systemImage="gearshape" action={music.setup}/>
          {!Device.isMac&&<Button title="关闭" systemImage="xmark" action={()=>dismiss()}/>}
        </Menu>
      </HStack>
      {music.feed()}
      {!!picks.length&&<Text font={22} fontWeight="bold" padding={{horizontal:18}}>新作推荐</Text>}
      {!!picks.length&&<ScrollView axes="horizontal" scrollIndicator="hidden">
        <HStack spacing={12} padding={{horizontal:18}}>
          {picks.map(({s,reason})=>
            <ZStack key={s.url} frame={{width:size,height:cardHeight+28}} background="#181818" clipShape={{type:"rect",cornerRadius:20,style:"continuous"}}>
              <Picture imageUrl={s.cover} resizable scaleToFill frame={{width:size,height:cardHeight+28}} clipped blur={25} opacity={.53}/>
              <HStack spacing={14} padding={14} frame={{width:size,height:cardHeight+28}} background={{colors:["rgba(10,10,10,0.05)","rgba(10,10,10,0.56)"],startPoint:{x:0,y:0},endPoint:{x:1,y:.7}}} contentShape="rect">
                <ZoomButton start={music.zoom.start} layer="release" label={reason+" "+s.title+" "+s.artist} tap={()=>void choose(s)}>{artwork(s.cover,side,side,10)}</ZoomButton>
                <VStack alignment="leading" spacing={5} frame={{maxWidth:"infinity",height:cardHeight,alignment:"leading"}}>
                  <Text font={12} fontWeight="semibold" lineLimit={1} minScaleFactor={.85} foregroundStyle="white">{reason}</Text>
                  <Button buttonStyle="plain" action={()=>{music.zoom.start("release");void choose(s)}}><Text font={wide?21:18} fontWeight="heavy" minScaleFactor={.9} lineLimit={2} multilineTextAlignment="leading" foregroundStyle="white">{s.title}</Text></Button>
                  {credit(s.artist,14,true,"",true)}
                  <Spacer/>
                  <Button buttonStyle="plain" action={()=>{music.zoom.start("release");void choose(s)}}><HStack spacing={5} frame={{minHeight:28}} contentShape="rect"><Text font={12} fontWeight="semibold" foregroundStyle="white">查看作品</Text><Image systemName="chevron.right" font={10} foregroundStyle="white"/></HStack></Button>
                </VStack>
              </HStack>
            </ZStack>
          )}
        </HStack>
      </ScrollView>}
      {shelf("更多新作",rest)}
      {music.recentlyPlayed()}
      {isHolo()&&<LazyVStack spacing={2} padding={{horizontal:18}}>
        {songs.slice(12).map(s=>row(s))}
        {busy&&<ProgressView/>}
        {!!note&&<Button title={note+" · 重试"} action={()=>void refresh()}/>}
        {home?.next&&!busy&&<Button buttonStyle="plain" action={()=>void refresh(true)}><Text foregroundStyle={accent} font={16} padding={12}>载入更多作品</Text></Button>}
      </LazyVStack>}
    </VStack>
  }
  const artistMode=!isHolo()&&metric==="followers"?"all":metric
  function artistTabs(){
    const modes=isHolo()&&stats?["all","rank","followers"] as const:["all","rank"] as const
    return <HStack spacing={0} padding={3} background={card} clipShape="capsule">
      {modes.map(mode=><Button key={mode} buttonStyle="plain" action={()=>setMetric(mode)}>
        <Text font={14} fontWeight="semibold" lineLimit={1} frame={{width:segmentWidth(w,modes.length),height:35}}
          foregroundStyle={artistMode===mode?accent:"secondaryLabel"} background={artistMode===mode?"white":"clear"} clipShape="capsule" contentShape="rect">
          {mode==="all"?"名单":mode==="rank"?"音乐榜":"关注者"}
        </Text>
      </Button>)}
    </HStack>
  }
  function browse(){
    if(!isHolo()&&tab===1)return <VStack spacing={14}>{heading(tabs[tab])}<VStack padding={{horizontal:18}}>{artistTabs()}</VStack>{music.artists()}</VStack>
    const cutsOnly=tab===3&&music.access&&!scope&&searchMode!=="全部"
    const results=tab===1||(!isHolo()&&tab===3&&!scope)?[]:(tab===2?list:scope?likes:pool).filter(match)
    const people=!isHolo()||tab===2||cutsOnly?[]:(directory?.items||[]).filter(m=>!q||(m.name+" "+m.alias).toLowerCase().includes(q))
    const starred=new Set(stars)
    const ranked=tab===1&&artistMode==="followers"&&stats?(directory?.items||[])
      .flatMap(m=>{
        const score=stats[artistKey(m.name)]?.followers
        return score==null?[]:[{m,score}]
      })
      .sort((a,b)=>b.score-a.score)
      .map(({m,score},i)=>({m,score,rank:i+1}))
      .filter(row=>people.includes(row.m)):undefined
    const candidates=ranked?ranked.map(row=>row.m):people.filter(m=>!scope||starred.has(m.url)).sort((a,b)=>Number(starred.has(b.url))-Number(starred.has(a.url)))
    const cols=wide?4:2,side=Math.floor((w-36-12*(cols-1))/cols)
    return <VStack spacing={15}>
      {heading(tabs[tab],tab===1?()=>void refresh():undefined)}
      <VStack spacing={12} padding={{horizontal:18}}>
        {tab===1&&artistTabs()}
        {find()}
        {tab===2&&<Button buttonStyle="plain" action={music.library}><HStack spacing={10} frame={{maxWidth:"infinity",height:43}} contentShape="rect"><Image systemName="music.note.list" foregroundStyle={accent}/><Text font={16} lineLimit={1} minScaleFactor={.8} fontWeight="semibold">我的歌单、收藏与最近播放</Text><Spacer/><Image systemName="chevron.right" foregroundStyle="secondaryLabel"/></HStack></Button>}
        {tab===3&&music.access&&<HStack spacing={0} padding={4} background={card} clipShape="capsule">
          {(["全部","歌回","MV","资料库"] as const).map(k=><Button key={k} buttonStyle="plain" action={()=>{
            setScope(k==="资料库");setSearchMode(k==="资料库"?"全部":k)
          }}>
            <Text font={14} lineLimit={1} minScaleFactor={.85} fontWeight="semibold" frame={{width:segmentWidth(w,4),height:36}}
              foregroundStyle={(scope?"资料库":searchMode)===k?chipText:"label"} background={(scope?"资料库":searchMode)===k?chip:"clear"} clipShape="capsule" contentShape="rect">{k}</Text>
          </Button>)}
        </HStack>}
        {tab===3&&!scope&&music.lookup(query,searchMode)}
        {(tab===2||tab===3&&!music.access)&&<HStack spacing={0} padding={4} background={card} clipShape="capsule">
          {(tab===2?["已收藏","浏览记录"]:["全部作品","资料库"]).map((name,i)=><Button key={name} buttonStyle="plain" frame={{maxWidth:"infinity"}} action={()=>tab===2?setFilter(i?"最近打开":"全部"):setScope(!!i)}>
            <HStack frame={{width:segmentWidth(w,2),height:36}} foregroundStyle={(tab===2?filter==="最近打开":scope)===!!i?chipText:"label"} background={(tab===2?filter==="最近打开":scope)===!!i?chip:card} clipShape="capsule" contentShape="rect">
              <Spacer/><Text font={14} fontWeight="semibold">{name}</Text><Spacer/>
            </HStack>
          </Button>)}
        </HStack>}
        {!!note&&<Button title={note+" · 重试"} action={()=>void refresh()}/>}
        {busy&&<ProgressView/>}
        {tab===3&&!cutsOnly&&!q&&!scope&&!!history.length&&<VStack spacing={6}>
          <HStack><Text font={19} fontWeight="bold">最近搜索</Text><Spacer/><Button buttonStyle="plain" action={()=>{setHistory([]);Storage.set(key("queries"),[])}}><Text foregroundStyle={accent}>清除</Text></Button></HStack>
          {history.map(v=><Button key={v} buttonStyle="plain" action={()=>setQuery(v)}><HStack frame={{height:44}} contentShape="rect"><Image systemName="clock" foregroundStyle="secondaryLabel"/><Text lineLimit={1} minScaleFactor={.9}>{v}</Text><Spacer/></HStack></Button>)}
        </VStack>}
        {tab===3&&!cutsOnly&&!q&&!scope&&<LazyVStack spacing={12}>
          {Array.from({length:Math.ceil(Math.min(limit,candidates.length)/cols)},(_,r)=><HStack key={String(r)} spacing={12} frame={{maxWidth:"infinity",alignment:"leading"}}>
            {candidates.slice(r*cols,(r+1)*cols).map(m=><Button key={m.url} buttonStyle="plain" action={()=>changeMember(m)}>
              <ZStack alignment="bottomLeading" frame={{width:side,height:side*.61}} background="tertiarySystemFill" clipShape={{type:"rect",cornerRadius:13}}>
                {!!m.avatar&&<Picture imageUrl={m.avatar} resizable scaleToFill frame={{width:side,height:side*.61}} clipped blur={{radius:side*.12,opaque:true}}/>}
                <HStack spacing={0} frame={{width:side,height:side*.61}} mask={<RoundedRectangle cornerRadius={0} frame={{width:side,height:side*.61}}
                  fill={{colors:["clear","white"],startPoint:{x:.39,y:.5},endPoint:{x:.61,y:.5}}}/>}>
                  <Spacer/>{artwork(m.avatar,side*.61,side*.61,.1)}
                </HStack>
                <HStack padding={8}><Text font={15} fontWeight="bold" lineLimit={1} foregroundStyle="label" minScaleFactor={.8} padding={{horizontal:9,vertical:5}} background="rgba(255,255,255,0.89)" clipShape="capsule">{m.alias||m.name}</Text></HStack>
              </ZStack>
            </Button>)}
          </HStack>)}
        </LazyVStack>}
        {tab===3&&!!q&&!cutsOnly&&!!candidates.length&&<Text font={18} fontWeight="bold" frame={{maxWidth:"infinity",alignment:"leading"}}>艺人</Text>}
        {ranked?<VStack key={metric} spacing={1}>{ranked.map(row=>person(row.m,row))}</VStack>:
          tab!==2&&(tab===1||!!q||scope)&&<LazyVStack key="directory" spacing={1}>{(tab===1?candidates:candidates.slice(0,limit)).map(m=>person(m))}</LazyVStack>}
        {tab===3&&candidates.length>limit&&<Button title="更多艺人" action={()=>setLimit(limit+16)}/>}
        {(tab===2||tab===3&&!cutsOnly&&(q!==""||scope))&&<LazyVStack spacing={2}>
          {tab===3&&!!q&&!!results.length&&<Text font={18} fontWeight="bold" frame={{maxWidth:"infinity",alignment:"leading"}} padding={{vertical:6}}>作品</Text>}
          {results.map(s=>row(s))}
          {!results.length&&(tab===2||!candidates.length)&&!busy&&!(tab===3&&music.access&&!scope)&&<Text padding={20} foregroundStyle="secondaryLabel">{q?"已加载的作品中没有匹配项":filter==="最近打开"?"还没有打开过作品":"点星标收藏作品"}</Text>}
        </LazyVStack>}
      </VStack>
    </VStack>
  }
  function artist(m:Member){
    const stat=stats?.[artistKey(m.name)]
    const rankID=sources.find(src=>src.artist===m.name)?.id||(stat?"pop_"+stat.id:"")
    const name=m.alias||m.name
    if(artistPane==="数据")return <VStack spacing={10} padding={{horizontal:18}}>
      <MusicTrend id={page?.bio?.channel} key={m.url} name={m.name} alias={m.alias} org="Hololive"/>
      {!!rankID&&<Button buttonStyle="plain" action={()=>showChart(rankID)}>
        <HStack padding={{horizontal:20}} frame={{maxWidth:"infinity",height:44}} contentShape="rect">
          <Image filePath={Script.directory+"/spotify.png"} resizable scaleToFit frame={{width:23,height:23}}/>
          <Text font={16} fontWeight="semibold">{rankID.startsWith("pop_")?"Spotify 热门歌曲":"Spotify 播放榜"}</Text><Spacer/><Image systemName="chevron.right"/>
        </HStack>
      </Button>}
    </VStack>
    if(artistPane==="歌曲")return <VStack spacing={6} foregroundStyle={bgInk}>
      <Performer key={m.url} channel={page?.bio?.channel} header={who=>{
        const theme=memberTheme("Hololive",who?.id||"",false,m.name,m.alias,who?.name)
        return <VStack spacing={4}>
        <VStack spacing={12} padding={{horizontal:18,top:4}}>
          <ZStack frame={{width:w-36,height:(w-36)/3.6}} clipShape={{type:"rect",cornerRadius:13}}>
            <ZStack frame={{width:w-36,height:(w-36)/3.6}} background={theme.soft} blur={{radius:18,opaque:true}}>
              {!!(who?.photo||m.avatar)&&<Picture imageUrl={who?.photo||m.avatar} resizable scaleToFill frame={{width:w-36,height:(w-36)/3.6}} clipped/>}
            </ZStack>
            <ChannelArt key={who?.id||m.url} id={who?.id}/>
          </ZStack>
          <HStack spacing={14}>
            <ZStack padding={2} background={theme.color} clipShape="circle">{artwork(who?.photo||m.avatar,68,68,34)}</ZStack>
            <VStack spacing={5} alignment="leading" frame={{maxWidth:"infinity",alignment:"leading"}}>
              <Text font={21} lineLimit={2} minScaleFactor={.82} fontWeight="bold">{who?.name||name}</Text>
              <Text font={14} lineLimit={2} foregroundStyle={light}>{page?.bio?.unit||m.name}</Text>
            </VStack>
          </HStack>
          <HStack spacing={8}>
            <Button buttonStyle="plain" accessibilityLabel="收藏艺人" action={()=>star(m)}>
              <HStack spacing={5} frame={{width:Math.max(68,Math.min(188,w-228)),height:44}} background={mystar?theme.soft:theme.color} foregroundStyle={mystar?theme.ink:theme.onColor} clipShape="capsule" contentShape="rect">
                <Image systemName={mystar?"heart.fill":"heart"}/><Text font={15} lineLimit={1} fontWeight="semibold">{mystar?"已收藏":"收藏"}</Text>
              </HStack>
            </Button>
            {controls("globe","打开官方成员主页",()=>open(m.url))}
            {controls("info","艺人资料",()=>setBio(!bio))}
            {controls("magnifyingglass","搜索演出",()=>who?music.push({kind:"lookup",singer:who}):performances(name))}
            {controls("square.and.arrow.up","分享艺人",()=>void ShareSheet.present([who?"https://music.holodex.net/channel/"+who.id:m.url]))}
          </HStack>
        </VStack>
      {bio&&<VStack spacing={6} padding={{horizontal:18}}>
        <Text font={17} fontWeight="bold">{m.name}</Text>
        <Text foregroundStyle={light} multilineTextAlignment="center">{join(page?.bio?.unit,page?.bio?.debut,page?.bio?.fans)}</Text>
        {who&&<ChannelInfo key={who.id} id={who.id} initial={{id:who.id,twitter:page?.bio?.twitter}}/>}
      </VStack>}

      </VStack>}} artistTracks={music.artistTracks} artist={m.name} alias={m.alias} access={music.access} connect={music.setup} search={performances} open={singer=>music.push({kind:"channel",singer})}/>

    </VStack>
    const visible=snapshot?.url===m.url?snapshot.songs:list
    const updated=visible!==list&&list.length>0&&(list.length!==visible.length||list.some((v,i)=>{
      const old=visible[i]
      return v.url!==old.url||v.title!==old.title||v.date!==old.date||v.kind!==old.kind
    }))
    const catalogueRows=updated?visible:list
    const works=byRelease(catalogueRows.filter(s=>(filter==="全部"||filter===s.kind)&&match(s)),earliest)
    if(busy&&!catalogueRows.length)return <Text padding={20} foregroundStyle={light}>正在整理作品…</Text>
    return <VStack spacing={8} foregroundStyle={bgInk}>
      <VStack spacing={6} padding={{horizontal:18}}>
        <HStack><Text font={w<360?19:22} lineLimit={1} minScaleFactor={.85} fontWeight="bold">音乐作品</Text><Spacer/>{catalogueRows.filter(s=>s.date).length>1&&<Button buttonStyle="plain" action={()=>setEarliest(v=>!v)}>
          <HStack spacing={4} padding={{horizontal:7}} frame={{height:42}} contentShape="rect"><Image systemName={earliest?"arrow.up":"arrow.down"} font={12}/><Text font={14}>{earliest?"最早":"最新"}</Text></HStack>
        </Button>}{updated?<Button buttonStyle="plain" action={()=>{pin({url:m.url,songs:list});if(!list.some(s=>s.kind===filter))setFilter("全部")}}><Text font={13} fontWeight="semibold" foregroundStyle={accent} frame={{height:42}} contentShape="rect">更新列表</Text></Button>:<Text font={13} foregroundStyle={light}>{works.length+" 项"}</Text>}{controls("magnifyingglass","查找作品",()=>{setSearch(!search);setQuery("")})}</HStack>
        {search&&<TextField title="查找作品" value={query} onChanged={setQuery} textFieldStyle="plain" padding={10} background="rgba(0,0,0,0.06)" clipShape="capsule"/>}
        <HStack spacing={0} padding={4} background="rgba(0,0,0,0.06)" clipShape="capsule">
          {["全部","专辑","EP","单曲"].filter(k=>k==="全部"||catalogueRows.some(s=>s.kind===k)).map((k,_,options)=><Button key={k} buttonStyle="plain" action={()=>setFilter(k)}>
            <Text font={14} fontWeight="semibold" foregroundStyle={filter===k?chipText:bgInk} frame={{width:segmentWidth(w,options.length),height:36}} background={filter===k?chip:"clear"} clipShape="capsule" contentShape="rect">{k}</Text>
          </Button>)}
        </HStack>
        <LazyVStack spacing={1}>{works.map(s=>row(s,true))}</LazyVStack>
        {!busy&&!works.length&&<Text foregroundStyle={light}>{q?"没有匹配的作品":"暂无作品"}</Text>}
      </VStack>
      {!!note&&<Button title={note+" · 重试"} action={()=>void refresh()}/>}
    </VStack>
  }
  function albumView(s:Song){
    const tracks=info?.tracks||[]
    const length=tracks.reduce((a,t)=>a+(t.duration||0),0)
    const artist=info?.artist||s.artist||member?.name||""
    const lead=leadTrack(tracks,s.title,info?.kind||s.kind)
    const leadAlias=lead!==s.title?s.title:s.alt
    const direct=info?.links||[]
    const destinations=(song?:{video:string,start:number})=><PlatformRow width={Math.min(w-40,460)} title={s.title} links={releaseLinks(direct,song)} open={platform}/>
    const text=<VStack spacing={5} alignment={wide?"leading":"center"} padding={{horizontal:18}}>
      <Text font={wide?30:24} fontWeight="heavy" lineLimit={3} minScaleFactor={.85} multilineTextAlignment={wide?"leading":"center"}>{s.title+(s.kind==="EP"?" - EP":"")}</Text>
      {credit(artist,18,true,s.artist)}
      <Text font={13} foregroundStyle={light}>{join(info?.genre||s.genre,(info?.date||s.date)?.slice(0,4),info?.kind||s.kind)}</Text>
      {reading&&<ProgressView/>}
    </VStack>
    return <VStack spacing={16} foregroundStyle={bgInk}>
      {wide?<HStack spacing={14} padding={{top:64,horizontal:32}} frame={{maxWidth:"infinity",alignment:"leading"}}>
        <Art song={s} size={Math.min(310,w*.35)}/>{text}
      </HStack>:<VStack spacing={0}>
        <ZStack frame={{width:w,height:w}} mask={<RoundedRectangle cornerRadius={0} fill={{
          stops:[{color:"black",location:0},{color:"black",location:.68},{color:"rgba(0,0,0,0.78)",location:.81},{color:"rgba(0,0,0,0)",location:1}],
          startPoint:"top",endPoint:"bottom"}} frame={{width:w,height:w}}/>}>
          {artwork(s.cover,w,w,0)}
        </ZStack>
        <VStack padding={{top:-Math.min(36,Math.round(w*.08))}}>{text}</VStack>
      </VStack>}
      <VStack spacing={16} padding={{horizontal:20}}>
        {!!lead&&!reading&&<ReleasePlayer width={w} key={s.url} title={lead} alt={leadAlias}
          artist={artistName(artist)} alias={s.artist||member?.name} access={music.access} connect={music.setup} play={(list,i,replace,mv)=>{
            const tracks=list.tracks.map(t=>t.mv?{...t,platforms:direct}:t)
            music.play({...list,tracks},i,replace,mv)
          }}
          choose={list=>music.push({kind:"detail",list})} search={performances} destinations={destinations}/>}
        {(!lead||reading)&&destinations()}
        {!!linkFailure&&<Button title="未能打开播放器或网页，点此重试" action={()=>void platform(linkFailure)}/>}
        {!!info?.description&&<Button buttonStyle="plain" action={()=>setShowMore(!showMore)}><Text lineLimit={showMore?100:3} multilineTextAlignment="leading" foregroundStyle={light}>{info.description}</Text></Button>}
        {!!status&&<Button title={status+" · 重试"} action={()=>{music.zoom.start("release");void choose(s)}}/>}
        {showFind&&<TextField title="在专辑中查找" textFieldStyle="plain" value={albumQuery} onChanged={setAlbumQuery} padding={10} background="rgba(0,0,0,0.06)" clipShape="capsule"/>}
        {!(tracks.length===1&&tracks[0].name.trim()===s.title.trim()&&lead&&!reading)&&<VStack spacing={0}>
          {tracks.map((t,i)=>t.name.toLowerCase().includes(albumQuery.trim().toLowerCase())?<VStack key={String(i)} spacing={0}>
            <Divider opacity={0.45}/>
            <Button buttonStyle="plain" accessibilityLabel={"播放 "+t.name} action={()=>playTrack(t.name,t.artist||artist,t.name===lead?leadAlias:undefined)}>
              <HStack spacing={10} frame={{maxWidth:"infinity",minHeight:54}} contentShape="rect">
                <Text font={14} lineLimit={1} minScaleFactor={.8} foregroundStyle={light} frame={{width:22}}>{i+1}</Text>
                <Text font={16} lineLimit={2} multilineTextAlignment="leading" frame={{maxWidth:"infinity",alignment:"leading"}}>{t.name}</Text>
                {!!t.duration&&<Text font={13} lineLimit={1} layoutPriority={1} foregroundStyle={light}>{time(t.duration)}</Text>}
                <Image systemName="waveform" font={15} foregroundStyle={light} frame={{width:28,height:42}}/>
              </HStack>
            </Button>
          </VStack>:null)}
        </VStack>}
        <VStack alignment="leading" spacing={4} frame={{maxWidth:"infinity",alignment:"leading"}} foregroundStyle={light}>
          <Text font={13}>{join(info?.date||s.date,tracks.length?tracks.length+" 首":undefined,length&&tracks.every(t=>t.duration)?time(length):undefined)}</Text>
          {!!info?.rights&&<Text font={12}>{info.rights}</Text>}
          {!!info?.code&&<Text font={12}>{info.code}</Text>}
          {officialSong(s)&&<Button buttonStyle="plain" action={()=>open(s.url)}><Text font={14} fontWeight="semibold" frame={{height:40}}>作品官网 ↗</Text></Button>}
        </VStack>

      </VStack>
    </VStack>
  }
  function returnOne(){
    if(music.active)music.back()
    else if(chartID)setChartID("")
    else if(selected)back()
    else if(member)changeMember()
  }
  const ranking=tab===1&&artistMode==="rank"
  const artistVisible=!!member&&!chartID
  const dockInset=music.mini||music.hasBar?146:76
  const artistHeader=48+4+35+6+8
  const immersive=!chartID&&!!(member||selected)
  const edgeBack=Device.isMac||!(music.active||chartID||immersive)?undefined:
    DragGesture({minDistance:18,coordinateSpace:"local"}).onEnded(({startLocation,translation})=>{
      if(startLocation.x<=20&&translation.width>=64&&translation.width>2*Math.abs(translation.height))returnOne()
    })
  return <ZStack alignment="bottom" frame={{width:w,height:h}} simultaneousGesture={edgeBack} environments={{colorScheme:"light"}} tint={accent} background={
    <RoundedRectangle cornerRadius={0} fill={bg} ignoresSafeArea={{regions:"container"}}/>
  }>
    <ZStack alignment="bottom" frame={{width:w,height:h}} accessibilityHidden={music.active} allowsHitTesting={!music.active}>
    {ranking&&<VStack key="artist-ranking" opacity={immersive||chartID?0:1} accessibilityHidden={immersive||!!chartID} allowsHitTesting={!immersive&&!chartID} spacing={12} frame={{width:w,height:h,alignment:"top"}}>
      {heading(tabs[tab],isHolo()?()=>void refresh():undefined)}
      <VStack spacing={10} padding={{horizontal:18,bottom:music.mini||music.hasBar?146:76}}>
        {artistTabs()}
        <MusicRank key={org} org={org} roster={directory?.items} visit={changeMember} channel={singer=>music.push({kind:"channel",singer})}/>
      </VStack>
    </VStack>}
    {(!ranking||!!member||!!chartID)&&<VStack spacing={0} frame={{width:w,height:h,alignment:"top"}} allowsHitTesting={!selected} accessibilityHidden={!!selected}>
      {member&&!chartID&&<VStack spacing={4} padding={{bottom:8}}>
        <HStack spacing={8} padding={{horizontal:14}} frame={{height:48}}>
          {controls("chevron.left","返回",returnOne,44,"clear")}
          <Text font={17} fontWeight="bold" lineLimit={1} frame={{maxWidth:"infinity"}}>{member.alias||member.name}</Text>
          {busy?<ProgressView frame={{width:44,height:44}}/>:controls("arrow.clockwise","刷新",()=>void refresh(),44,"clear")}
        </HStack>
        <HStack spacing={0} padding={3} background={card} clipShape="capsule">
          {["歌曲","作品","数据"].map(pane=><Button key={pane} buttonStyle="plain" action={()=>{if(pane!==artistPane){setArtistPane(pane);setBio(false)}}}>
            <Text font={14} fontWeight="semibold" frame={{width:segmentWidth(w),height:35}}
              foregroundStyle={artistPane===pane?accent:"secondaryLabel"} background={artistPane===pane?"white":"clear"} clipShape="capsule" contentShape="rect">{pane}</Text>
          </Button>)}
        </HStack>
      </VStack>}
      <ScrollView key={org+(chartID?"chart"+chartID:member?member.url+artistPane:String(tab))}
        frame={{width:w,height:artistVisible?Math.max(1,h-artistHeader-dockInset):h}} clipped>
        <VStack spacing={0} frame={{width:w}} padding={{bottom:member&&!chartID?12:music.mini||music.hasBar?164:94}}>
          {chartID?chartView():member?artist(member):tab===0?discovery():browse()}
        </VStack>
      </ScrollView>
    </VStack>}
    {selected&&<ScrollView key={selected.url} frame={{width:w,height:h}} background={backdrop(selected.cover)} {...music.zoom.style("release")}>
      <VStack spacing={0} frame={{width:w}} padding={{bottom:music.mini||music.hasBar?164:94}}>{albumView(selected)}</VStack>
    </ScrollView>}
    {immersive&&selected&&<VStack frame={{width:w,height:h,alignment:"top"}}>
      <HStack spacing={8} padding={{horizontal:14,top:8}}>
        {controls("chevron.left","返回",returnOne,44,"rgba(255,255,255,0.88)")}
        <Spacer/>
        {selected&&controls(liked(selected)?"star.fill":"star",liked(selected)?"取消收藏":"收藏作品",()=>heart(selected),40,"rgba(255,255,255,0.88)")}
        {selected&&(info?.tracks.length||0)>5&&controls("magnifyingglass","在专辑中查找",()=>{setShowFind(!showFind);setAlbumQuery("")},40,"rgba(255,255,255,0.88)")}
        {selected&&controls("square.and.arrow.up","分享",()=>{void ShareSheet.present([selected.url])},40,"rgba(255,255,255,0.88)")}
      </HStack>
    </VStack>}
    <RoundedRectangle cornerRadius={0} frame={{width:w,height:artistVisible&&!selected?dockInset:dockInset+32}}
      fill={{colors:["rgba(255,255,255,0)","rgba(255,255,255,0.82)",bg],startPoint:"top",endPoint:"bottom"}} allowsHitTesting={false}/>
    <MusicDock w={w} tab={tab} go={go}/>
    {music.hasBar&&<VStack padding={{horizontal:12,bottom:72}}>{music.bar()}</VStack>}
    </ZStack>
    <ZStack alignment="bottom">{music.overlay()}</ZStack>
    {music.playerLayer()}

  </ZStack>
}
async function main(){
  await Navigation.present({element:<GeometryReader>{p=><App width={p.size.width} height={p.size.height} top={p.safeAreaInsets.top} bottom={p.safeAreaInsets.bottom}/>}</GeometryReader>,width:780,height:790,newWindow:Device.isMac,modalPresentationStyle:"fullScreen",swipeBackBehavior:"disabled"})
  Script.exit()
}
void main()

