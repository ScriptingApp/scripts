import {Picture} from "./picture"
import {useColorScheme,type VirtualNode} from "scripting"
import {memberTheme,memberColor} from "./oshi"
import {WorkCover,WorksBoard,LiveBoard,byAudience} from "./discovery"
import {Board,savedMetric,type Entry} from "./ranking"
import {loadChannel} from "./channelInfo"
import {today,compact,iso,Switch} from "./trend"
import {flushHistory,backfill,points,monthly,record,recentUploads,type Upload} from "./channelHistory"
import {orgKey,getOrg,isHolo} from "./org"
import {installMemberPages,StatusPill,Portrait,MemberBanner,IdolPage} from "./member"
import {useFollowChanges} from "./memberRoute"
import {directory,refreshChannels} from "./people"
import {DexAccess} from "./access"
import {PlaybackContext,useVideoSheet} from "./player"
import { RelatedLink } from "./related"
import {
  Button,
  GeometryReader, SVG, useMemo, Menu,
  HStack,
  Image,
  TextField,
  LazyVStack,

  Navigation,
  NavigationLink,
  NavigationStack,
  RoundedRectangle,
  Script,
  ScrollView,


  Spacer,
  LazyVGrid,
  Text,
  VStack,
  ZStack,


  useEffect, useState,
} from "scripting"
import { memberChannel, loadFollowed, profileFor } from "./data"
import type { IdolProfile } from "./data"
import type { Stream } from "./types"
import { holodexKey, useFeed, ranked } from "./feed"
import { filterItems } from "./panel"
import { CategoryBar, LiveRail, Dock, VideoCard, VideoCover, usePalette } from "./mobile"
import {Library,FollowUpdates} from "./library"
import {shelves,isShelf} from "./media"
import {clock} from "./schedule"
import { alertsEnabled,setAlerts,syncFollowNotifications } from "./notifications"
const PINK = "#FF6A9B"
installMemberPages()
function FollowShelf({names,changed}:{names:string[],changed:()=>void}){
  const [pick,setPick]=useState("")
  const name=names.includes(pick)?pick:names[0]
  const p=useMemo(()=>profileFor(name),[name])
  const palette=usePalette()
  return <VStack spacing={10}>
    {names.length>1&&<ScrollView axes="horizontal" scrollIndicator="hidden">
      <HStack spacing={6} padding={{horizontal:18}}>
        {names.map(n=><Button buttonStyle="plain" key={n} action={()=>setPick(n)}>
          <Text font={13} fontWeight="semibold" padding={{vertical:8,horizontal:12}} foregroundStyle={name===n?palette.blue:"label"} background={name===n?"#4088FF20":palette.card} clipShape="capsule">{n}</Text>
        </Button>)}
      </HStack>
    </ScrollView>}
    <NavigationLink buttonStyle="plain" accessibilityLabel={name+" 的主页"} destination={<IdolPage name={name} avatar={p.illustration} onChanged={changed}/>}>
      <ZStack padding={{horizontal:18}} animation={{animation:Animation.snappy({duration:0.18}),value:name}}><MemberBanner key={name} p={p} status="查看成员主页  ›"/></ZStack>
    </NavigationLink>

  </VStack>
}

function DataSourceSettings({changed}:{changed?:()=>void}){
  return <ScrollView toolbarVisibility={{visibility:"visible",bars:["navigationBar"]}} navigationTitle="数据源设置" navigationBarTitleDisplayMode="inline" background="systemGroupedBackground">
    <VStack spacing={14} padding={16}>
      <DexAccess accent="#2674EF" changed={()=>{Storage.set(orgKey("holo_updated"),0,{shared:true});changed?.()}}/>
      <Text font="subheadline" foregroundStyle="secondaryLabel">{"上次日程 · "+(Storage.get<string>(orgKey("holo_source"),{shared:true})||"等待刷新")}</Text>
    </VStack>
  </ScrollView>
}

function RankedWorks({id,open,date,play}:{id:string,open:boolean,date:number,play:(v:Upload)=>void}){
  const end=iso(date)
  const list=recentUploads(id).filter(v=>v.date<=end).slice(0,open?3:1)
  return <VStack spacing={6} padding={{leading:29}} frame={{maxWidth:"infinity",minHeight:68,alignment:"leading"}}>
    {!list.length&&<Text font={12} foregroundStyle="secondaryLabel">这期暂无对应作品</Text>}
    {list.map(v=><Button key={v.id} buttonStyle="plain" accessibilityLabel={"播放 "+v.title} action={()=>play(v)}>
      <HStack spacing={8} frame={{maxWidth:"infinity",height:66}} contentShape="rect">
        <WorkCover video={v}/>
        <VStack alignment="leading" spacing={4} frame={{maxWidth:"infinity",alignment:"leading"}}>
          <Text font={14} fontWeight="semibold" multilineTextAlignment="leading" lineLimit={2}>{v.title}</Text>
          <Text monospacedDigit font={12} lineLimit={1} minScaleFactor={.8} foregroundStyle="secondaryLabel">{compact(v.views)+" 播放 · "+v.date.slice(5).replace("-","/")}</Text>
        </VStack>
      </HStack>
    </Button>)}
  </VStack>
}

function useDirectory(){
  const [channels,setChannels]=useState(()=>directory())
  useEffect(()=>{
    let active=true
    void refreshChannels().then(list=>{if(active)setChannels(list)}).catch(()=>{})
    return ()=>{active=false}
  },[])
  return channels
}
async function fillHistory(ordered:ReturnType<typeof directory>,active:()=>boolean,update:()=>void,refreshViews:boolean){
  let cursor=0,updated=0
  const fallback:string[]=[]
  async function worker(){
    while(active()&&cursor<ordered.length){
      const c=ordered[cursor++]
      await backfill(c.id)
      if(refreshViews&&points(c.id,2).at(-1)?.[0]!==today())fallback.push(c.id)
      if(active()&&Date.now()-updated>=900){updated=Date.now();update()}
    }
    while(active()&&fallback.length){
      await loadChannel(fallback.shift()!).catch(()=>{})
      if(active()&&Date.now()-updated>=900){updated=Date.now();update()}
    }
  }
  await Promise.all([worker(),worker()])
  if(active())update()
}
function HotWorks({play,query}:{play:ReturnType<typeof useVideoSheet>["play"],query:string}){
  const channels=useDirectory()
  const [revision,tick]=useState(0),[busy,wait]=useState(true)
  const ordered=useMemo(()=>[...channels].sort((a,b)=>(b.view_count??0)-(a.view_count??0)),[channels])
  useEffect(()=>{
    let active=true
    wait(true)
    void fillHistory(ordered,()=>active,()=>tick(n=>n+1),false).finally(()=>{flushHistory();if(active)wait(false)})
    return ()=>{active=false}
  },[ordered])
  const entries=useMemo(()=>ordered.map(c=>({id:c.id,name:profileFor(c.name,c.photo||"",c).name})),[ordered,revision])
  return <WorksBoard entries={entries} play={play} query={query} busy={busy}/>
}
function ChannelRanking({channels,changed,play,section}:{section:number,play:ReturnType<typeof useVideoSheet>["play"],channels:ReturnType<typeof directory>,changed:()=>void}){
  const org=getOrg()
  const [metric,select]=useState(savedMetric(org)),[revision,tick]=useState(0)
  const [busy,wait]=useState(false)
  const ordered=useMemo(()=>{
    const key=metric?"view_count":"subscriber_count"
    return [...channels].sort((a,b)=>(b[key]??0)-(a[key]??0))
  },[channels,metric])
  useEffect(()=>{
    let active=true
    if(section===1)return
    const at=Storage.get<number>(orgKey("holodex_channels_v2")+"_at")
    if(at&&at<=Date.now()){
      record(channels,at)
      tick(v=>v+1)
    }
    wait(true)
    void fillHistory(ordered,()=>active,()=>tick(v=>v+1),metric===1).finally(()=>{flushHistory();if(active)wait(false)})
    return ()=>{active=false}
  },[ordered,metric,section])
  const entries:Entry[]=useMemo(()=>ordered.map(c=>{
    const p=profileFor(c.name,c.photo||"",c)
    return {id:c.id,name:p.name,color:memberColor(org,c.id,p.name,c.english_name),points:section===1?[]:points(c.id,metric?2:1),
      monthly:section===1?undefined:monthly(c.id,metric?2:1),
      works:(open:boolean,date:number)=><RankedWorks key={c.id} id={c.id} open={open} date={date}
        play={v=>play({id:v.id,title:v.title,channel:c.id,talent:p.name,avatar:c.photo,type:"video"})}/>,
      portrait:(link=false)=> <NavigationLink buttonStyle="plain" accessibilityLabel={p.name+" 的主页"} destination={<IdolPage name={p.name} channelId={c.id} avatar={p.illustration} onChanged={changed}/>}>
        {link?<HStack spacing={4} padding={{horizontal:6}} frame={{height:40}} foregroundStyle="#057EB4"><Text font={14} fontWeight="semibold">成员主页</Text><Image systemName="chevron.right" font={11}/></HStack>:<Portrait p={p} size={36}/>}
      </NavigationLink>}
  }),[section,metric,revision,ordered,changed,play])
  return <VStack spacing={10}>
    {section===1?<LiveBoard entries={entries} play={play}/>:
    <Board weekly scope={org} title="频道排行" labels={["订阅数","视频播放数"]} accent="#057EB4" source="Holodex · DigitalCreators"
    entries={entries} metric={metric} select={select} busy={busy}
    error={!channels.length?"暂无成员，请检查数据源设置":undefined}/>
    }
  </VStack>
}

function IdolsListPage({streams,changed,play}:{play:ReturnType<typeof useVideoSheet>["play"],streams:Stream[],changed:()=>void}) {
  const [term,setTerm]=useState("")
  const [scope,setScope]=useState("全部")
  const palette=usePalette()
  const followed=useMemo(()=>loadFollowed(),[streams])
  const scheduleByName=useMemo(()=>new Map([...streams].reverse().map(s=>[s.talent,s])),[streams])
  const live=useMemo(()=>new Set(streams.filter(s=>s.isLive).map(s=>s.talent)),[streams])
  const [page,setPage]=useState(0)
  const channels=useDirectory()
  const allProfiles=useMemo(()=>{
    const images=Storage.get<Record<string,string>>(orgKey("holo_images"))||{}
    const profiles=new Map<string,{profile:IdolProfile,channelId?:string,alias:string,inactive:boolean}>()
    // Use the channel ID to merge aliases. Keep the exact names used for alerts and favourites.
    const streamsByName=new Map(streams.map(s=>[s.talent,s]))
    const byId=new Map(channels.map(c=>[c.id,c]))
    for(const name of new Set([...followed,...streamsByName.keys(),...Object.keys(images),...channels.map(c=>c.name)])){
      const stream=streamsByName.get(name)
      const channel=byId.get(stream?.channel||"")||memberChannel(name,channels)
      const id=channel?.id||name
      if(profiles.has(id))continue
      const profile=profileFor(name,stream?.avatar||images[name]||channel?.photo||"",channel)
      profiles.set(id,{profile,channelId:channel?.id||stream?.channel,alias:[name,channel?.name,channel?.english_name,profile.group].join(" ").normalize("NFKC").toLowerCase(),inactive:!!channel?.inactive})
    }
    return [...profiles.values()].sort((a,b)=>Number(followed.includes(b.profile.name))-Number(followed.includes(a.profile.name))||Number(b.profile.name in images)-Number(a.profile.name in images))
  },[streams,followed,channels])
  const q=term.trim().normalize("NFKC").toLowerCase()
  const shown=allProfiles.filter(({profile:p,alias,inactive})=>alias.includes(q)&&(scope==="全部"|| (scope==="关注"?followed.includes(p.name):scope==="已停更"?inactive:live.has(p.name))))
  const header=<VStack spacing={14}>
      <HStack><Text font={30} fontWeight="bold">成员</Text><Spacer/>
        <Text font={12} foregroundStyle="secondaryLabel">{allProfiles.length+" 位  ·  "+live.size+" 位直播中"}</Text>
      </HStack>
      <Switch labels={["名单","增长","直播排行"]} index={page} on={setPage} color="#057EB4"/>
  </VStack>
  // Give the active board the space left by the header and the safe-area dock.
  if(page!==0)return <VStack navigationTitle={Device.isMac?"VTuber Now":""} navigationBarTitleDisplayMode="inline"
    spacing={10} padding={{horizontal:18,top:10,bottom:6}} frame={{maxWidth:"infinity",maxHeight:"infinity",alignment:"top"}}>
    {header}
    <ChannelRanking section={page-1} play={play} key={getOrg()} channels={channels} changed={changed}/>
  </VStack>
  return <ScrollView navigationTitle={Device.isMac?"VTuber Now":""} navigationBarTitleDisplayMode="inline">
    <VStack spacing={14} padding={{horizontal:18,top:10,bottom:24}}>
      {header}
      <HStack spacing={8} padding={11} background={palette.card} clipShape="capsule">
        <Image systemName="magnifyingglass" foregroundStyle="secondaryLabel"/>
        <TextField title="搜索" prompt="搜索成员" value={term} onChanged={setTerm} textFieldStyle="plain"/>
        {!!term && <Button buttonStyle="plain" action={()=>setTerm("")}><Image systemName="xmark.circle.fill" foregroundStyle="secondaryLabel"/></Button>}
      </HStack>
      <CategoryBar options={channels.some(c=>c.inactive)?["全部","直播中","关注","已停更"]:["全部","直播中","关注"]} filter={scope} setFilter={setScope}/>
      {!shown.length && <Text foregroundStyle="secondaryLabel" padding={24}>{q?"没有找到该成员":scope==="关注"?"还没有关注成员":"暂无直播成员"}</Text>}
      <LazyVGrid columns={[{size:{type:"adaptive",min:270},spacing:12}]} spacing={1} clipShape={{type:"rect",cornerRadius:20}}>
        {shown.map(({profile:p,channelId})=>{
          const active=live.has(p.name)
          const next=scheduleByName.get(p.name)
          const likes=followed.includes(p.name)
          return <NavigationLink key={channelId||p.name} buttonStyle="plain" destination={<IdolPage name={p.name} channelId={channelId} avatar={p.illustration} onChanged={changed}/>}>
            <HStack spacing={12} padding={{horizontal:13,vertical:10}} background={palette.card}>
              <Portrait p={p} size={46} live={active}/>
              <VStack alignment="leading" spacing={4} frame={{maxWidth:"infinity",alignment:"leading"}}>
                <HStack spacing={5}>
                  <Text font={15} fontWeight="bold" lineLimit={1}>{p.name}</Text>
                  {likes&&<Image systemName="heart.fill" font={12} foregroundStyle="#F13457"/>}
                </HStack>
                <Text font={12} foregroundStyle="secondaryLabel" lineLimit={1}>{next?.title||p.group}</Text>
              </VStack>
              {active?<HStack spacing={4} padding={{horizontal:8,vertical:5}} background="#FC315619" clipShape="capsule">
                <Image systemName="waveform" font={11} foregroundStyle="#FB345A"/>
                <Text font={11} fontWeight="bold" foregroundStyle="#FB345A">直播</Text>
              </HStack>:next?<Text font={12} foregroundStyle={palette.blue}>{next.day+" "+next.time}</Text>:<Image systemName="chevron.right" font={12} foregroundStyle="tertiaryLabel"/>}
            </HStack>
          </NavigationLink>
        })}
      </LazyVGrid>
    </VStack>
  </ScrollView>
}

const topics:Record<string,RegExp>={
  "联动":/コラボ|collab|聯動|联动|凸待ち|対談|オフ会|with |w\//i,
  "杂谈":/雑談|雜談|杂谈|chatting|zatsudan|free talk|morning talk/i,
  "游戏":/ゲーム|game|minecraft|マイクラ|GTA|mario|マリオ|pok[eé]mon|ポケモン|モンハン|street fighter|ホラー|valorant|apex/i
}

function StreamDetail({ stream, width, onFollowChanged }: { stream: Stream; width:number; onFollowChanged?: () => void }) {
  const viewer=useVideoSheet()
  const theme=memberTheme(getOrg(),stream.channel||memberChannel(stream.talent)?.id||"",useColorScheme()==="dark",stream.talent)
  const clipsURL = `https://holo-clips.com/watch/${stream.id}`
  return (
    <ScrollView sheet={viewer.sheet} toolbarVisibility={{visibility:"visible",bars:["navigationBar"]}} navigationTitle={stream.talent} navigationBarTitleDisplayMode="inline" background={theme.wash}>
      <VStack spacing={20} padding={{ bottom: 36 }}>
        <Button buttonStyle="plain" action={()=>{viewer.watch(stream)}}>
          <ZStack alignment="bottomTrailing" background="#13223F">
            <VideoCover id={stream.id} url={stream.thumbnail}/>
            <HStack padding={10}><StatusPill stream={stream}/></HStack>
          </ZStack>
        </Button>
        <Text font={18} fontWeight="bold" multilineTextAlignment="leading" frame={{maxWidth:"infinity",alignment:"leading"}} padding={{horizontal:16}}>{stream.title||stream.talent}</Text>
        <VStack spacing={12} padding={{ horizontal: 18 }}>
          <NavigationLink destination={<IdolPage name={stream.talent} channelId={stream.channel} avatar={stream.avatar} onChanged={onFollowChanged} />} buttonStyle="plain">
            <HStack spacing={14} padding={16} frame={{ maxWidth: "infinity" }} background="secondarySystemGroupedBackground" clipShape={{ type: "rect", cornerRadius: 18, style: "continuous" }}>
              <Picture imageUrl={stream.avatar} resizable={true} scaleToFill={true} frame={{ width: 56, height: 56 }} clipShape="circle" />
              <VStack alignment="leading" spacing={4} frame={{ maxWidth: "infinity" }}>
                <Text font={18} fontWeight="bold" foregroundStyle="label">{stream.talent}</Text>
                <Text font={13} foregroundStyle="secondaryLabel">成员主页 · 关注 · 频道会员</Text>
              </VStack>
              <Image systemName="chevron.right" font={14} foregroundStyle={theme.ink} />
            </HStack>
          </NavigationLink>
          <Button action={() => { viewer.watch(stream) }} buttonStyle="plain" frame={{ maxWidth: "infinity" }}>
            <HStack spacing={9} frame={{width:Math.min(width-36,440),height:50}} contentShape="rect" background={theme.color} clipShape="capsule">
              <Image systemName="play.fill" foregroundStyle={theme.onColor} font={18} />
              <Text font={17} fontWeight="bold" foregroundStyle={theme.onColor}>{stream.isLive?"观看直播":"查看预告"}</Text>
            </HStack>
          </Button>
          <RelatedLink video={stream} theme={theme}/>
          <Button foregroundStyle={theme.ink} title="在 holo-clips 继续搜索" buttonStyle="plain" action={()=>{void Safari.openURL(clipsURL)}}/>
        </VStack>
      </VStack>
    </ScrollView>
  )
}

const brandMark=`<svg xmlns="http://www.w3.org/2000/svg" width="108" height="72" viewBox="0 0 108 72">
<defs><linearGradient id="sea" x1="0%" y1="0%" x2="90%" y2="90%">
<stop offset="0%" stop-color="#16DBDE"/><stop offset="55%" stop-color="#069FFB"/><stop offset="100%" stop-color="#3855FD"/>
</linearGradient></defs>
<path fill="url(#sea)" d="M54 0C9 0 0 0 0 36S9 72 54 72 108 72 108 36 99 0 54 0Z"/>
<path fill="#96FFF4" fill-opacity=".42" d="M5 10Q11 0 54 0H68L27 45Z"/>
<path fill="#3238DA" fill-opacity=".32" d="M31 71L87 22 105 57Q102 72 60 72Z"/>
<path fill="#FFFFFF" d="M42 18Q42 15 45 16.5L76 34Q79 36 76 38L45 55.5Q42 57 42 54Z"/>
</svg>`

import {OrgMenu} from "./orgMenu"
// Place the player above the whole navigation stack, including pushed pages.
// A full-height sheet would still obscure and intercept the list after a drag.
function MobilePlayback({content}:{content:VirtualNode}){
  const player=useVideoSheet()
  return <GeometryReader>{g=><ZStack alignment="top" frame={{width:g.size.width,height:g.size.height}} clipped
    animation={{animation:Animation.easeOut(.22),value:player.sheet.isPresented}}>
    <PlaybackContext.Provider value={{play:player.play}}>{content}</PlaybackContext.Provider>
    {player.overlay(g.size)}
  </ZStack>}</GeometryReader>
}
function playbackRoot(content:VirtualNode){
  return <PlaybackContext.Provider value={{}}>{Device.isMac?content:<MobilePlayback content={content}/>}</PlaybackContext.Provider>
}
export default function Home(){
  const [org,setOrg]=useState(getOrg())
  return playbackRoot(<GeometryReader>{proxy=><Main key={org} switchOrg={setOrg} width={proxy.size.width} compact={proxy.size.height<540} narrow={proxy.size.width<365}/>}</GeometryReader>)
}
function Main({compact,narrow,width=390,switchOrg}:{switchOrg?:(s:string)=>void,compact:boolean,narrow:boolean,width?:number}) {
  const viewer=useVideoSheet()
  const {items,loading,error,updated,reload}=useFeed()
  const [selectedStream,selectStream]=useState(()=>{
    const {widgetStream,org}=Script.queryParameters||{}
    return widgetStream&&org===getOrg()?items.find(s=>s.id===widgetStream):undefined
  })
  const detailSheet={isPresented:!!selectedStream,onChanged:(open:boolean)=>{if(!open)selectStream(undefined)},
    content:selectedStream?playbackRoot(<NavigationStack><StreamDetail stream={selectedStream} width={width} onFollowChanged={changed}/></NavigationStack>):<VStack/>}
  const [filter, setFilter] = useState("全部")
  const [searching,setSearching]=useState(false)
  const [query, setQuery] = useState("")
  const [topic,setTopic]=useState("全部")
  const [scope,setScope]=useState("全部")
  const [tab, setTab] = useState(0)
  const [followedVersion, setFollowedVersion] = useState(0)
  const followed=useMemo(()=>loadFollowed(),[items,followedVersion,tab])
  const streams=useMemo(()=>ranked(items,followed),[items,followed])
  const alertFailed=Storage.get<boolean>("holo_alert_failed")
  const palette=usePalette()
  const [on,setOn]=useState(()=>alertsEnabled())
  const hot=tab===0&&filter==="热门"
  const [audienceOrder,orderLive]=useState(true)
  const library=tab===0 && isShelf(filter)?filter:null
  const term=query.trim().toLowerCase()
  const visibleStreams=useMemo(()=>{
    if(hot||tab>1||library||tab===1&&isShelf(scope))return []
    const topicFilter=tab===0&&topic!=="全部"?topics[topic]:undefined
    const results=!term&&!topicFilter?streams:streams.filter(s=>{
      const tag=(s.topic||"").replace(/_/g," ")
      return (!topicFilter||topicFilter.test(s.title+" "+tag))&&
        (!term||(s.title+" "+s.talent+" "+(s.aliases||"")+" "+tag).toLowerCase().includes(term))
    })
    const filtered=filterItems(tab===1?filterItems(results,"关注",followed):results,tab===1?scope:filter,followed)
    return tab===0&&filter==="直播中"&&audienceOrder?byAudience(filtered):filtered
  },[streams,tab,topic,term,scope,filter,followed,library,hot,audienceOrder])
  const followFeed=tab===1&&followed.length>0&&(scope==="全部"||isShelf(scope))
  const [refreshID,bump]=useState(0)
  function refreshPage(){
    if(followFeed)bump(n=>n+1)
    return reload()
  }
  const grouped=(tab===0?filter:scope)==="全部"&&!query.trim()
  const pinned=(s:Stream)=>tab===0&&followed.includes(s.talent)
  const sections=grouped?[
    {label:"关注的直播",items:visibleStreams.filter(s=>s.isLive&&pinned(s))},
    {label:"关注的预告",items:visibleStreams.filter(s=>!s.isLive&&pinned(s))},
    {label:"正在直播",items:visibleStreams.filter(s=>s.isLive&&!pinned(s))},
    {label:"即将开始",items:visibleStreams.filter(s=>!s.isLive&&!pinned(s))}
  ].filter(g=>g.items.length):[{label:"",items:visibleStreams}]
  function changed(){
    setFollowedVersion(v=>v+1)
    if(!Device.isMac) void syncFollowNotifications(streams)
  }
  useFollowChanges(changed)
  const header=<VStack spacing={compact?5:12}>
        <HStack spacing={5} padding={{horizontal:narrow?12:18}}>
          <SVG code={brandMark} resizable frame={{width:narrow?30:36,height:narrow?20:24}}/>
          {tab?<Text font={18} fontWeight="bold" lineLimit={1}>我的关注</Text>:<OrgMenu onChange={switchOrg}/>}
          <Spacer/>
          <HStack spacing={narrow?0:5}>
            <Button buttonStyle="plain" accessibilityLabel="搜索" action={()=>{setQuery("");setSearching(!searching)}}>
              <Image contentTransition="symbolEffectReplace" systemName={searching?"xmark":"magnifyingglass"} font={19} frame={{width:narrow?38:44,height:44}}/>
            </Button>
            <Button buttonStyle="plain" accessibilityLabel={on?"关闭开播和预告提醒":"开启开播和预告提醒"} action={()=>{setAlerts(!on);setOn(!on);changed()}}>
              <Image systemName={on?"bell":"bell.slash"} font={19} frame={{width:narrow?38:44,height:44}} foregroundStyle={on?"label":"secondaryLabel"}/>
            </Button>
            <NavigationLink buttonStyle="plain" destination={<DataSourceSettings changed={()=>void reload()}/> }><Image systemName="gearshape" font={19} frame={{width:narrow?38:44,height:44}}/></NavigationLink>
          </HStack>
        </HStack>
        {searching && <HStack transition={Transition.opacity().combined(Transition.offset({x:0,y:-8}))} spacing={8} padding={11} background={palette.card} clipShape="capsule">
          <Image systemName="magnifyingglass" foregroundStyle="secondaryLabel"/>
          <TextField title="搜索" prompt={hot?"搜索作品或成员":followFeed?"搜索成员或已加载作品":library?"搜索"+library+"标题或简介":"搜索直播或成员"} textFieldStyle="plain" value={query} onChanged={setQuery} autofocus/>
          {!!query && <Button buttonStyle="plain" action={()=>setQuery("")}><Image systemName="xmark.circle.fill" foregroundStyle="secondaryLabel"/></Button>}
        </HStack>}
        <HStack spacing={4} padding={{horizontal:10}}>
          {tab ? <CategoryBar options={["全部","直播中","预告",...shelves]} filter={scope} setFilter={setScope} narrow/> :
            <CategoryBar options={["全部","直播中","预告","热门",...shelves]} filter={filter} setFilter={setFilter} narrow={narrow} home/>}
          <Spacer/>
          {!tab&&!library&&!hot&&<Menu buttonStyle="plain" label={<Image systemName={topic==="全部"?"line.3.horizontal.decrease.circle":"line.3.horizontal.decrease.circle.fill"} font={18} foregroundStyle={topic==="全部"?"secondaryLabel":palette.blue} frame={{width:28,height:32}}/>}>
            {filter==="直播中"&&<Button title={audienceOrder?"改为关注优先":"按在线人数排序"} action={()=>orderLive(!audienceOrder)}/>}
            {["全部",...Object.keys(topics)].map(t=><Button key={t} title={t==="全部"?"全部主题":t} action={()=>setTopic(t)}/>)}
            <Button title="刷新日程" action={()=>void reload()}/>
          </Menu>}
          {!!tab && <Button buttonStyle="plain" accessibilityLabel="刷新关注动态" action={()=>void refreshPage()}>
            <HStack spacing={4}>
              {(tab===1&&!followFeed&&!narrow) && <Text font={11} foregroundStyle={error?PINK:"secondaryLabel"}>{error?"重试":loading?"…":updated?clock(updated):""}</Text>}
              <Image systemName="arrow.clockwise" font={15} foregroundStyle="secondaryLabel" frame={{width:32,height:38}} contentShape="rect"/>
            </HStack>
          </Button>}
        </HStack>
  </VStack>
  return <NavigationStack>
    <ZStack sheet={selectedStream?detailSheet:viewer.sheet} toolbarVisibility={Device.isMac?undefined:{visibility:"hidden",bars:["navigationBar"]}}>
      {!Device.isMac && <RoundedRectangle cornerRadius={0} fill={palette.surface} ignoresSafeArea={{regions:"container"}}/>}
      <VStack spacing={0} frame={{maxWidth:"infinity",maxHeight:"infinity"}} background={palette.surface} safeAreaInset={{bottom:{spacing:0,content:
        <HStack spacing={8} padding={{horizontal:12,bottom:compact?5:8}}>
          <Dock width={Math.min(480,width-24)} compact={compact} tab={tab} select={i=>{if(i===tab)return;setTab(i);setQuery("");setSearching(false)}}/>
        </HStack>
      }}}>
    <ZStack>
    {hot?<VStack spacing={10} padding={{top:compact?4:10,bottom:6}} frame={{maxWidth:"infinity",maxHeight:"infinity",alignment:"top"}} navigationTitle={Device.isMac?"VTuber Now":""} navigationBarTitleDisplayMode="inline">
      {header}
      <VStack padding={{horizontal:14}}><HotWorks play={viewer.play} query={query}/></VStack>
    </VStack>:tab<2 ? <ScrollView refreshable={refreshPage} navigationTitle={Device.isMac?"VTuber Now":""} navigationBarTitleDisplayMode="inline">
      <VStack spacing={compact?5:12} padding={{horizontal:0,top:compact?4:10,bottom:24}}>
        {header}
        {!tab&&!library&&topic!=="全部"&&<Button buttonStyle="plain" action={()=>setTopic("全部")}>
          <HStack spacing={6} padding={{horizontal:14}} frame={{maxWidth:"infinity",alignment:"leading"}}>
            <Text font={13} foregroundStyle={palette.blue}>{topic+" · "+visibleStreams.length+" 场"}</Text><Image systemName="xmark.circle.fill" foregroundStyle="secondaryLabel"/>
          </HStack>
        </Button>}
        {(tab===1?scope!=="预告":filter==="直播中") && !searching && visibleStreams.some(s=>s.isLive) && <LiveRail compact={compact} items={visibleStreams}/>}
        {library ? <Library rosterVersion={updated} key={library} kind={library} query={query}/> : <VStack spacing={compact?5:12}>
        {!!error && !!streams.length && <Text font="caption" foregroundStyle={PINK}>日程更新失败，正在显示上次的结果</Text>}
        {alertFailed && on && <Text font="caption" foregroundStyle={PINK}>请检查 Scripting 通知权限</Text>}
        {!visibleStreams.length && (followFeed ? (scope==="全部"&&!query.trim()?
          <FollowShelf names={followed} changed={changed}/>:null) :
          <VStack spacing={12} padding={24} frame={{maxWidth:"infinity"}} background={palette.card} clipShape={{type:"rect",cornerRadius:20}}>
          <Image systemName={error?"wifi.exclamationmark":tab?"heart.circle":"play.tv"} font={30} foregroundStyle={palette.blue}/>
          <Text foregroundStyle="secondaryLabel">{loading?"正在读取日程…":error?(!isHolo()&&!holodexKey()?"请在齿轮设置中连接 Holodex":"暂时无法获取日程"):query.trim()?"没有匹配的内容":tab?(followed.length?scope==="预告"?"关注的成员暂未发布预告":"关注的成员暂未开播":"关注成员后，在这里查看动态"):"暂无匹配的直播"}</Text>
          {!loading&&!error&&!!tab&&<Button buttonStyle="plain" action={()=>{if(followed.length)setScope("全部");else setTab(2);setSearching(false);setQuery("")}}>
            <HStack padding={{horizontal:18,vertical:11}} background="#2877F7" clipShape="capsule">
              <Text font={14} fontWeight="semibold" foregroundStyle="white">{followed.length?"查看全部动态":"浏览成员"}</Text>
            </HStack>
          </Button>}
          {!!error && <Button title="重试" action={()=>void reload()}/>}
        </VStack>)}
        {sections.map(g=><VStack spacing={compact?6:10} key={g.label||"all"}>
          {!!g.label&&<HStack spacing={7} padding={{horizontal:15,top:4}}>
            <Image systemName={g.label.startsWith("关注")?"heart.fill":g.label==="正在直播"?"dot.radiowaves.left.and.right":"clock"} foregroundStyle={g.label==="即将开始"?palette.blue:"#F32852"} font={15}/>
            <Text font={17} fontWeight="bold">{g.label}</Text>
            <Text font={14} foregroundStyle="secondaryLabel">{String(g.items.length)}</Text><Spacer/>
          </HStack>}
        <LazyVGrid columns={[{size:{type:"adaptive",min:285},spacing:14,alignment:"top"}]} spacing={16}>
          {(followFeed&&grouped?g.items.slice(0,2):g.items).map(s=><VideoCard watch={viewer.watch} following={followed.includes(s.talent)} compact={compact} key={s.id} s={s} changed={changed} artist={<IdolPage name={s.talent} channelId={s.channel} avatar={s.avatar} onChanged={changed}/>} detail={<StreamDetail width={width} stream={s} onFollowChanged={changed}/>}/>)}
        </LazyVGrid>
        {followFeed&&grouped&&g.items.length>2&&<Button buttonStyle="plain" title={"查看全部"+g.label} padding={10} action={()=>setScope(g.items[0].isLive?"直播中":"预告")}/>}
        </VStack>)}
        {followFeed&&<FollowUpdates key={scope+":"+followed.join("|")} names={followed} scope={scope} query={query} refresh={refreshID} play={viewer.play}/>}
        </VStack>}
      </VStack>
    </ScrollView>:<IdolsListPage play={viewer.play} streams={streams} changed={changed}/>}
    </ZStack>
      </VStack>
    </ZStack>
  </NavigationStack>
}
async function run() {
  if (Device.isMac) {
    await Navigation.present({element:<Home/>,width:428,height:792})
  } else {
    await Navigation.present({
      element:<Home/>,
      newWindow:false,
      modalPresentationStyle:"fullScreen",
      swipeBackBehavior:"dismiss"
    })
  }
  Script.exit()
}
run()
