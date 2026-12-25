import {Picture} from "./picture"
import {MemberRoute,CreditLink} from "./memberRoute"
import {orgKey,getOrg,isHolo} from "./org"
import {directory,refreshChannels} from "./people"
import {dex as fetchDex,reason} from "./dexClient"
import {channelOK,videoOK} from "./videoModel"
import {useVideoSheet} from "./player"
import { RelatedLink } from "./related"
import { ScrollView,AbortController, Menu,NavigationLink,Button,HStack,Image,ProgressView,LazyVGrid,TextField,RoundedRectangle,Spacer,Text,VStack,ZStack,fetch,useEffect,useState,useRef,useMemo } from "scripting"
import { memberChannel,loadFollowed,profileFor } from "./data"
import {collabRows,type Collaboration,type Row,readArchive,archiveRows,sortClips,type ArchiveFilter} from "./archive"
import { cachedStreams,videoInfo,holodexKey } from "./feed"
import { featuredNames,interleave,parseMedia,shelves,yt,type Shelf } from "./media"
import { VideoLink,CategoryBar,glass,usePalette,VideoCover } from "./mobile"
import type { Content } from "./types"

const group="hololive 官方"
const translators:Record<string,string>={"飛鼠工坊":"@owlceanratbirb","單推的DD":"@HoloDDMan"}
const clipperIds:Record<string,string>={"飛鼠工坊":"UCQQZwDRzuDZwe9q0Tldtx6Q","單推的DD":"UCX6fKN_3fpg5aq_G9WinaBg"}
const sources=()=>[...new Set([...loadFollowed(),...(isHolo()?[group]:[]),...directory().filter(c=>!c.inactive).map(c=>c.name),...cachedStreams().map(s=>s.talent),...Object.keys(Storage.get<Record<string,string>>(orgKey("holo_samples"))||{})])]
const searchURL=(name:string)=>yt+"/results?search_query="+encodeURIComponent(getOrg()+" "+name+" 中文 烤肉")
async function resolveMember(name:string){
  if(name===group)return yt+"/@hololive"
  const active=cachedStreams().filter(s=>s.talent===name)
  for(const s of active){
    if(s.channel?.startsWith(yt+"/"))return s.channel
    if(s.channel&&/^UC[\w-]{22}$/.test(s.channel))return yt+"/channel/"+s.channel
  }
  const sample=Storage.get<Record<string,string>>(orgKey("holo_samples"))?.[name]
  const history=Storage.get<Record<string,string[]>>(orgKey("holo_sample_history"))?.[name]||[]
  const ids=new Set([...active.map(s=>s.id),sample,...history])
  for(const id of [...ids].filter(Boolean).slice(0,3)){
    if(!id)continue
    const info=await videoInfo(id)
    if(info.channel)return info.channel
  }
  const profile=profileFor(name,"")
  if(!profile.youtube.endsWith("/@hololive"))return profile.youtube
  throw Error("未能定位成员频道，可切换来源或在 YouTube 查看")
}

async function identify(name:string,list:ReturnType<typeof directory>){
  const known=memberChannel(name,list)
  if(known)return known?.id
  // Official schedule IDs identify the host even when aliases do not match.
  const recent=Storage.get<Record<string,string>>(orgKey("holo_samples"))?.[name]
  const past=Storage.get<Record<string,string[]>>(orgKey("holo_sample_history"))?.[name]||[]
  const ids=[recent,...past].filter(videoOK).slice(0,3)
  if(!ids.length)return
  const videos=await fetchDex<{id:string,channel?:{id:string}}[]>("videos?id="+ids.join(","))
  const hosts=new Set(videos.filter(v=>ids.includes(v.id)).map(v=>v.channel?.id).filter(channelOK))
  if(hosts.size===1)return list.find(c=>hosts.has(c.id))?.id
}
const clipStep=24
type Page={preview?:boolean,total?:number,at:number,items:Content[],next?:number}
const cacheKey="hololive_media_v1"
const pages=new Map<string,Page>()
let restored=false
function restore(){
  if(restored)return
  restored=true
  try{
    const saved=Storage.get<[string,Page][]>(cacheKey)
    if(!Array.isArray(saved))return
    for(const pair of saved.slice(-6)){
      if(!Array.isArray(pair))continue
      const [key,page]=pair
      if(typeof key!=="string"||key.includes("|search:")||!Array.isArray(page?.items))continue
      const age=Date.now()-page.at
      if(age>=0&&age<86400000&&page.items.every(v=>v&&videoOK(v.id)&&typeof v.title==="string"&&typeof v.talent==="string"))pages.set(key,page)
    }
  }catch{}
}
let writePending=false
function remember(key:string,result:Page){
  pages.delete(key)
  pages.set(key,result)
  if(pages.size>16)pages.delete(pages.keys().next().value!)
  // Only retain recent metadata, never the source HTML or images.
  if(writePending)return
  writePending=true
  setTimeout(()=>{
    writePending=false
    try{Storage.set(cacheKey,[...pages].filter(([k,v])=>!k.includes("|search:")&&v.items.length<=150).slice(-6))}catch{}
  },200)
}
type RequestSlot={task:Promise<Page>,controller:AbortController,users:Set<object>}
const fetching=new Map<string,RequestSlot>()
function release(owner:object){
  for(const [key,slot] of fetching){
    if(!slot.users.delete(owner)||slot.users.size)continue
    fetching.delete(key)
    slot.controller.abort()
  }
}
const memberWait=12000
const listError=(e:unknown)=>e instanceof Error&&e.message==="列表加载超时"?e.message:reason(e)
const backupDelay=3000
const freshPage=(p:Page)=>Date.now()-p.at<(p.preview?60000:900000)
async function bounded<T>(task:Promise<T>,ms:number):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|undefined
  try{
    return await Promise.race([task,new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(Error("列表加载超时")),ms)
    })])
  }finally{if(timer!==undefined)clearTimeout(timer)}
}
// Only the first, newest, unfiltered member shelf can use a channel preview.
// Keep the archive alive if YouTube returns an empty tab or a consent page.
function firstPage(main:Promise<Page>,backup:()=>Promise<Page>){
  return new Promise<Page>((resolve,reject)=>{
    let started=false,failed=false,mainFailed=false,problem:unknown
    function start(){
      if(started)return
      started=true
      backup().then(resolve,()=>{failed=true;if(mainFailed)reject(problem)})
    }
    const timer=setTimeout(start,backupDelay)
    main.then(value=>{clearTimeout(timer);resolve(value)},error=>{
      clearTimeout(timer);problem=error;mainFailed=true
      if(failed)reject(error)
      else start()
    })
  })
}
function page(kind:Shelf,name:string,force:boolean,owner:object,filter?:ArchiveFilter,append=false,snapshot?:Page,member?:string):Promise<Page>{
  const k=kind+"|"+name
  const saved=snapshot||pages.get(k)
  if(!force && !append && saved && freshPage(saved))return Promise.resolve(saved)
  const pending=fetching.get(k)
  if(pending){
    pending.users.add(owner)
    return member?bounded(pending.task,memberWait):pending.task
  }
  const controller=new AbortController()
  const signal=controller.signal
  const requestedOrg=getOrg()
  function check(){if(requestedOrg!==getOrg()||signal.aborted)throw Error("已切换频道")}
  const load=async()=>{
    if(filter){
      let offset=append?saved?.next||0:0
      const byID=new Map((append?saved?.items||[]:[]).map(t=>[t.id,t]))
      const prior=byID.size
      let more=false,total=append?saved?.total:undefined
      const memberClips=kind==="烤肉"&&!filter.clipper&&!!filter.channel&&!filter.term
      // Holodex uses a single stream type for uploads and replays. Advance by
      // raw page length even when only a few rows belong on this shelf.
      for(let i=0;i<2;i++){
        const result=await readArchive(kind,{...filter,total},offset,signal,undefined,force)
        check()
        const items=archiveRows(result.rows,kind)
        for(const item of items)byID.set(item.id,item)
        total=result.total
        more=result.more
        offset+=result.count
        if(!more||byID.size-prior>=(memberClips?clipStep:1))break
      }
      const items=[...byID.values()]
      sortClips(items,filter.oldest)
      const result={items,total,at:Date.now(),next:more?offset:undefined}
      return result
    }
    const channel=kind!=="烤肉"?await resolveMember(name):translators[name]?yt+"/"+translators[name]:searchURL(name)
    const url=channel.includes("/results?")?channel:channel+(kind==="回放"?"/streams":"/videos")
    async function readPage(address=url,ownerID=""){
    check()
    const response=await fetch(address,{signal,timeout:12,headers:{"Accept-Language":"en-US,en;q=0.8","User-Agent":"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"}})
    if(!response.ok)throw Error("YouTube HTTP "+response.status)
    const html=await response.text()
    check()
    return parseMedia(html,kind,ownerID?address:channel,channel.includes("/results?")?"":name,ownerID)
    }
    let items:Content[]
    try{items=await readPage()}catch(error){
        if(!String(error).includes("暂未返回视频列表"))throw error
        await new Promise<void>(resolve=>setTimeout(resolve,1000))
        items=await readPage()
    }
    check()
    if(!items.length && saved?.items.length)throw Error("未读取到新内容")
    const result={items,at:Date.now()}
    return result
  }
  async function preview():Promise<Page>{
    check()
    const channel=yt+"/channel/"+filter!.channel
    const url=channel+(kind==="回放"?"/streams":"/videos")
    const res=await fetch(url,{signal,timeout:7,headers:{"Accept-Language":"en-US,en;q=0.8","User-Agent":"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"}})
    if(!res.ok)throw Error("频道暂不可用")
    const html=await res.text()
    check()
    const items=parseMedia(html,kind,channel,member)
    if(!items.length)throw Error("频道无可用预览")
    return {items,at:Date.now(),preview:true}
  }
  const canPreview=member&&filter&&channelOK(filter.channel)&&kind!=="烤肉"&&!filter.oldest&&!filter.term&&!append&&!saved?.items.length
  const request=canPreview?firstPage(load(),preview):load()
  const task=(member?bounded(request,memberWait):request).then(result=>{
    check()
    remember(k,result)
    if("preview" in result&&result.preview)controller.abort()
    return result
  }).catch(error=>{
    if(!signal.aborted)controller.abort()
    throw error
  }).finally(()=>{if(fetching.get(k)?.controller===controller)fetching.delete(k)})
  fetching.set(k,{task,controller,users:new Set([owner])})
  return task
}
function MediaSkeleton(){
  const palette=usePalette()
  const dark=palette.card!=="#FFFFFF"
  const bar=dark?"#343B4A":"#E4EAF3"
  return <VStack spacing={0} background={palette.card} clipShape={{type:"rect",cornerRadius:16,style:"continuous"}} accessibilityHidden>
    <RoundedRectangle cornerRadius={0} aspectRatio={{value:16/9,contentMode:"fit"}} frame={{maxWidth:"infinity"}}
      fill={{colors:dark?["#222B39","#35435A","#263347"]:["#DEE7F4","#F0F5FC","#DFE8F7"],startPoint:{x:0,y:0},endPoint:{x:1,y:0.65}}}/>
    <VStack spacing={10} alignment="leading" padding={{horizontal:15,vertical:14}}>
      <RoundedRectangle cornerRadius={6} fill={bar} frame={{maxWidth:"infinity",height:13}}/>
      <RoundedRectangle cornerRadius={5} fill={bar} frame={{width:156,height:11}}/>
      <HStack spacing={10}>
        <RoundedRectangle cornerRadius={18} fill={bar} frame={{width:36,height:36}}/>
        <VStack alignment="leading" spacing={6}>
          <RoundedRectangle cornerRadius={5} fill={bar} frame={{width:96,height:10}}/>
          <RoundedRectangle cornerRadius={4} fill={bar} frame={{width:66,height:8}}/>
        </VStack>
        <Spacer/>
      </HStack>
    </VStack>
  </VStack>
}

function MediaDetail({v}:{v:Content}){
  const viewer=useVideoSheet()
  function play(){
    viewer.play(v)
  }
  return <ScrollView sheet={viewer.sheet} navigationTitle={v.talent} navigationBarTitleDisplayMode="inline" background="systemGroupedBackground">
    <VStack alignment="leading" spacing={16}>
      <Button buttonStyle="plain" accessibilityLabel={"播放 "+v.title} action={play}>
        <ZStack>
          <VideoCover id={v.id} url={v.thumbnail}/>
          <Image systemName="play.fill" foregroundStyle="white" font={23} frame={{width:54,height:54}} background="rgba(0,0,0,0.48)" clipShape="circle"/>
        </ZStack>
      </Button>
      <VStack alignment="leading" spacing={14} padding={{horizontal:18,bottom:24}}>
        <Text font={19} fontWeight="bold">{v.title}</Text>
        <Text font={13} foregroundStyle="secondaryLabel">{[v.publishedAt,v.duration,v.viewCount,v.topic?.replace(/_/g," ")].filter(Boolean).join(" · ")}</Text>
        <CreditLink credit={{name:v.talent,channelId:v.channel,avatar:v.avatar,clip:v.type==="clip",video:v.id}}/>
        {v.sourceCredits?.map(c=><CreditLink key={c.channelId||c.video} credit={c} meta="原片成员"/>)}
        <RelatedLink video={v}/>
      </VStack>
    </VStack>
  </ScrollView>
}

function MediaTile({v,watchVideo,showKind}:{showKind?:boolean,v:Content,watchVideo:(v:Content)=>void}){
  const palette=usePalette()
  const credits=v.sourceCredits?.length?v.sourceCredits:v.sourceNames?.flatMap(name=>{
    const c=memberChannel(name)
    return c?[{name:c.name,channelId:c.id,avatar:c.photo,video:""}]:[]
  })
  function play(){
    watchVideo(v)
  }
  return <VStack spacing={0} background={palette.card} clipShape={{type:"rect",cornerRadius:16,style:"continuous"}}>
    <VideoLink id={v.id} label={"查看详情 "+v.title} detail={<MediaDetail v={v}/>}>
      <ZStack alignment="bottomTrailing" background="#13223F">
        <VideoCover id={v.id} url={v.thumbnail}/>
        {(showKind||!!v.duration)&&<HStack spacing={5} padding={{horizontal:8,vertical:5}} background="rgba(10,14,24,0.84)" clipShape={{type:"rect",cornerRadius:7}} offset={{x:-9,y:-9}}>
          <Text font={12} fontWeight="bold" foregroundStyle="white">{[showKind?(v.type==="clip"?"烤肉":v.type==="replay"?"回放":"视频"):"",v.duration].filter(Boolean).join("  ")}</Text>
        </HStack>}
      </ZStack>
    </VideoLink>
    <VStack alignment="leading" spacing={9} padding={{horizontal:15,vertical:13}} frame={{maxWidth:"infinity",alignment:"leading"}}>
      <VideoLink id={v.id} label={"查看详情 "+v.title} detail={<MediaDetail v={v}/>}><Text font={16} fontWeight="bold" lineLimit={2} multilineTextAlignment="leading" frame={{maxWidth:"infinity",minHeight:32,alignment:"leading"}}>{v.title}</Text></VideoLink>
      {credits?.length?<VStack spacing={0} alignment="leading">
        {credits.map(c=><CreditLink key={c.channelId||c.video} credit={c} meta="原片成员"/>)}
      </VStack>:!!v.sourceNames?.length&&<Text font={12} lineLimit={1} foregroundStyle={palette.blue}>{"原片 · "+v.sourceNames.join("、")}</Text>}
      <HStack spacing={9}>
      <NavigationLink buttonStyle="plain" accessibilityLabel={v.talent+" 的主页"} destination={<MemberRoute name={v.talent} channelId={v.channel} avatar={v.avatar} clip={v.type==="clip"} video={v.id}/>}>
        <HStack spacing={9} frame={{maxWidth:"infinity",minHeight:44}} contentShape="rect">
        <ZStack frame={{width:36,height:36}} background="#2974F5" clipShape="circle">
          <Text foregroundStyle="white" fontWeight="bold">{v.talent.slice(0,1)}</Text>
          {!!v.avatar && <Picture imageUrl={v.avatar} resizable scaleToFill frame={{width:36,height:36}} clipShape="circle"/>}
        </ZStack>
      <VStack alignment="leading" spacing={4} frame={{maxWidth:"infinity",alignment:"leading"}}>
        <Text font={14} fontWeight="semibold" lineLimit={1}>{v.talent}</Text>
        <Text font={12} lineLimit={1} foregroundStyle="secondaryLabel">{[v.publishedAt,v.viewCount,v.topic?.replace(/_/g," ")].filter(Boolean).join(" · ")}</Text>
      </VStack>
        </HStack>
      </NavigationLink>
      <RelatedLink video={v} inline/>
      <Button buttonStyle="plain" accessibilityLabel="直接播放" action={play}><Image systemName="play.fill" font={16} frame={{width:40,height:44}} contentShape="rect"/></Button>
      </HStack>
    </VStack>
  </VStack>
}
const recentKey="holo_recent_channels_v1"
function ChannelPicker({choices,source,choose,kind}:{choices:string[],source:string,choose:(n:string)=>void,kind:Shelf}){
  const palette=usePalette()
  const [search,setSearch]=useState("")
  const [offset,setOffset]=useState(0)
  const images=useMemo(()=>Storage.get<Record<string,string>>(orgKey("holo_images"))||{},[])
  const likes=useMemo(()=>new Set(loadFollowed()),[])
  const names=useMemo(()=>{
    const recent=Storage.get<string[]>(recentKey)||[]
    const top=kind==="烤肉"&&isHolo()?Object.keys(translators):[]
    return [...new Set([source,...likes,...recent,...top,...choices])].filter(n=>choices.includes(n))
  },[choices,source])
  const q=search.trim().toLowerCase()
  const results=q?names.filter(n=>n.toLowerCase().includes(q)):names
  const start=offset<results.length?offset:0
  function pick(n:string){
    const recent=Storage.get<string[]>(recentKey)||[]
    Storage.set(recentKey,[n,...recent.filter(v=>v!==n)].slice(0,6))
    choose(n)
  }
  return <VStack spacing={9} padding={10} background={palette.card} clipShape={{type:"rect",cornerRadius:18}}>
    <HStack spacing={7} padding={10} background={palette.surface} clipShape="capsule">
      <Image systemName="magnifyingglass" foregroundStyle="secondaryLabel" font={14}/>
      <TextField title="搜索频道" prompt="搜索频道或成员" textFieldStyle="plain" value={search} onChanged={v=>{setSearch(v);setOffset(0)}}/>
      {!!search&&<Button buttonStyle="plain" action={()=>{setSearch("");setOffset(0)}}><Image systemName="xmark.circle.fill" foregroundStyle="secondaryLabel"/></Button>}
    </HStack>
    {!results.length&&<Text foregroundStyle="secondaryLabel" padding={10}>没有匹配的频道</Text>}
    <LazyVGrid columns={[{size:{type:"adaptive",min:133},spacing:8}]} spacing={7}>
      {results.slice(start,start+6).map(n=><Button key={n} buttonStyle="plain" accessibilityLabel={"选择频道 "+n} action={()=>pick(n)}>
        <ZStack frame={{maxWidth:"infinity",height:46}} contentShape="rect">
          <RoundedRectangle cornerRadius={12} fill={n===source?"#388BFF28":palette.surface} frame={{maxWidth:"infinity",height:46}}/>
          <HStack spacing={7} padding={{horizontal:8}}>
            {images[n]?<Picture imageUrl={images[n]} resizable scaleToFill frame={{width:30,height:30}} clipShape="circle"/>:<Image systemName="play.rectangle.fill" foregroundStyle={palette.blue} frame={{width:30,height:30}}/>}
            <Text font={13} fontWeight="semibold" lineLimit={1} frame={{maxWidth:"infinity",alignment:"leading"}}>{n}</Text>
            {n===source?<Image systemName="checkmark" font={12} foregroundStyle={palette.blue}/>:likes.has(n)&&<Image systemName="heart.fill" font={11} foregroundStyle="#F33457"/>}
          </HStack>
        </ZStack>
      </Button>)}
    </LazyVGrid>
    {results.length>6&&<HStack spacing={10}>
      <Button buttonStyle="plain" accessibilityLabel="上一页频道" action={()=>setOffset(start?start-6:Math.floor((results.length-1)/6)*6)}>
        <Image systemName="chevron.left" frame={{width:42,height:32}} contentShape="rect"/>
      </Button>
      <Spacer/>
      <Text font={12} foregroundStyle="secondaryLabel">{(start/6+1)+" / "+Math.ceil(results.length/6)+"   ·   "+results.length+" 个频道"}</Text>
      <Spacer/>
      <Button buttonStyle="plain" accessibilityLabel="下一页频道" action={()=>setOffset(start+6>=results.length?0:start+6)}>
        <Image systemName="chevron.right" frame={{width:42,height:32}} contentShape="rect"/>
      </Button>
    </HStack>}
  </VStack>
}

export function Library({kind,member,channelId,query="",rosterVersion,uploader=false}:{uploader?:boolean,kind:Shelf,rosterVersion?:number,member?:string,channelId?:string,query?:string}){
  const viewer=useVideoSheet()
  const palette=usePalette()
  restore()
  const owner=useRef({})
  const [source,setSource]=useState(member||"精选")
  const [oldest,setOldest]=useState(false)
  const [resolved,resolve]=useState<string>()
  const [lang,setLang]=useState(uploader?"all":"zh")
  const languages:Record<string,string>={zh:"中文",en:"英语",ja:"日语",all:"全部语言"}
  const [picking,setPicking]=useState(false)
  function choose(n:string){
    setPicking(false)
    if(n===source)return
    seq.current++;setNotice("");setLoading(true);setLimit(8);setSource(n)
  }
  const [round,setRound]=useState(()=>Math.floor(Date.now()/900000))
  const [limit,setLimit]=useState(member&&kind==="烤肉"?clipStep:8)
  const [notice,setNotice]=useState("")
  const [loading,setLoading]=useState(true)
  const [revision,refresh]=useState(0)
  const seq=useRef(0)
  const names=useMemo(()=>kind==="烤肉"&&isHolo()?Object.keys(translators):sources(),[kind,round,rosterVersion])
  const choices=useMemo(()=>kind==="烤肉"?[...new Set([...names,...sources().filter(n=>n!==group)])]:names,[names])
  const automatic=source==="精选"&&kind!=="烤肉"
  const selected=useMemo(()=>{
    if(!automatic)return source==="精选"?names:[source]
    const pool=names.filter(n=>n!==group&&n!=="ホロライブ")
    const members=featuredNames(pool,round)
    return kind==="视频"?[group,...members]:members.length?members:[group]
  },[automatic,source,names,kind,round])
  const cached=(n:string)=>pages.get(kind+"|"+n)
  const channel=useMemo(()=>{
    if(source==="精选")return
    if(channelOK(channelId))return channelId
    if(kind==="烤肉"&&clipperIds[source])return clipperIds[source]
    const id=memberChannel(source)?.id||cachedStreams().find(s=>s.talent===source)?.channel
    return channelOK(id)?id:member&&channelOK(resolved)?resolved:undefined
  },[source,rosterVersion,channelId,resolved,member,kind])
  useEffect(()=>{
    if(!member||channel||!holodexKey())return
    let active=true
    void bounded(refreshChannels().catch(()=>directory()).then(list=>active?identify(member,list):undefined),5000).then(id=>{if(active)resolve(id||"")}).catch(()=>{if(active)resolve("")})
    return ()=>{active=false}
  },[member,channel])
  const preferDex=useMemo(()=>!!holodexKey()&&(source==="精选"||!!channel),[source,channel,round,rosterVersion])
  const term=preferDex?query.trim().slice(0,120):""
  const byTime=preferDex
  const identifying=!!member&&!channel&&resolved===undefined&&!!holodexKey()
  const step=byTime?clipStep:8
  const byUploader=kind==="烤肉"&&(uploader||(!channelId&&!!clipperIds[source]))
  const baseName=orgKey("Holodex:")+(byUploader?"uploader:":"")+(channel||"org")+":"+kind+":"+lang+(byTime?(oldest?":oldest":":newest"):"")
  const dexName=baseName+(term?"|search:"+term:"")
  const dex=preferDex?pages.get(kind+"|"+dexName):undefined
  const local=term?cached(baseName):undefined
  const scoped=!isHolo()||identifying||!!member&&preferDex||preferDex&&oldest
  const lists=useMemo(()=>dex?[dex.items]:local?[local.items]:scoped?[]:selected.map(n=>cached(n)?.items||[]),[dex,local,scoped,selected,kind,revision])
  const q=query.trim().toLowerCase()
  const visible=useMemo(()=>lists.map(list=>list.filter(v=>
    (!q||!!dex||(v.title+" "+v.talent+" "+(v.topic||"")).toLowerCase().includes(q))
  )),[lists,q,dex])
  const shown=useMemo(()=>interleave(visible),[visible])
  // Only the mixed local feed has one list per selected source. While a
  // member archive is cold, visible is empty until its first request runs.
  const contributing=source==="精选"&&!dex&&!local&&!scoped
    ?selected.filter((_,i)=>visible[i]?.length):[]
  async function reload(force=false,append=false){
    const ticket=++seq.current
    setNotice("")
    if(preferDex){
      if(!force&&!append&&dex&&freshPage(dex)){setLoading(false);return}
      setLoading(true)
      try{
        await page(kind,dexName,force,owner.current,{channel,lang,term,oldest,clipper:byUploader},append,undefined,member)
        if(seq.current===ticket){refresh(v=>v+1);setLoading(false);if(append)setLimit(n=>n+step)}
        return
      }catch(error){
        if(seq.current!==ticket)return
        if(!isHolo()||term||dex||lang!=="zh"||member||oldest){setNotice(listError(error)+(dex?"，已保留上次内容":local?"，仅搜索已加载内容":""));setLoading(false);return}
        setNotice("Holodex 暂不可用，显示频道列表")
      }
    }
    if(!isHolo()){setNotice("请在设置中连接 Holodex 并选择已收录的频道");setLoading(false);return}
    const pending=selected.filter(n=>force||Date.now()-(cached(n)?.at||0)>=900000)
    if(!pending.length){setLoading(false);return}
    setLoading(true)
    const failed:string[]=[]
    async function worker(){
      while(seq.current===ticket&&pending.length){
        const n=pending.shift()!
        try{
          await page(kind,n,force,owner.current,undefined,false,undefined,member)
          if(seq.current===ticket)refresh(v=>v+1)
        }catch{failed.push(n)}
      }
    }
    await Promise.all([worker(),worker()])
    if(seq.current!==ticket)return
    if(failed.length)setNotice(failed.join("、")+" 暂时无法刷新"+(failed.some(n=>cached(n))?"，已保留上次的内容":"，请重试或切换频道"))
    setLoading(false)
  }
  useEffect(()=>{
    if(identifying)return
    const id=owner.current
    setLimit(step)
    if(preferDex){setLoading(!dex);setNotice("")}
    const immediate=member&&!term&&!shown.length
    if(immediate)void reload()
    const timer=immediate?undefined:setTimeout(()=>void reload(),term&&!dex?420:shown.length?90:25)
    const rotate=automatic?setInterval(()=>setRound(n=>n+1),900000):undefined
    return ()=>{if(timer!==undefined)clearTimeout(timer);if(rotate!==undefined)clearInterval(rotate);seq.current++;release(id)}
  },[kind,source,round,preferDex,dexName,identifying,selected.join("|")])
  const refreshControl=<Button buttonStyle="plain" accessibilityLabel="刷新列表" action={()=>void reload(true)}>
        {loading?<ProgressView frame={{width:44,height:44}}/>:<Image systemName="arrow.clockwise" font={15} foregroundStyle={palette.blue} frame={{width:44,height:44}} contentShape="rect"/>}
      </Button>
  const countLabel=dex?.preview?"YouTube · 最新":byTime?(dex?.total!=null?"共 "+dex.total+" 条":"已加载 "+shown.length+" 条"):shown.length+" 条"
  return <VStack sheet={viewer.sheet} spacing={10}>

    {!member&&<HStack spacing={8} padding={{horizontal:18}}>
      <Button buttonStyle="plain" accessibilityLabel="选择频道" action={()=>setPicking(v=>!v)}>
        <HStack spacing={6} padding={{horizontal:12,vertical:10}} background={palette.card} clipShape="capsule" contentShape="rect">
          <Image systemName="person.2.fill" font={13} foregroundStyle={palette.blue}/>
          <Text font={13} fontWeight="semibold" lineLimit={1}>{picking?"收起频道":preferDex&&source==="精选"?"全部频道":automatic?"自动汇总":source==="精选"?"烤肉频道":source}</Text>
          <Image systemName={picking?"chevron.up":"chevron.down"} font={10}/>
        </HStack>
      </Button>
      {source!=="精选"&&<Button buttonStyle="plain" accessibilityLabel="恢复汇总" action={()=>choose("精选")}>
        <Image systemName="xmark.circle.fill" foregroundStyle="secondaryLabel" frame={{width:30,height:36}} contentShape="rect"/>
      </Button>}
      <Spacer/>
      {preferDex&&refreshControl}
    </HStack>}
    {byTime&&<HStack spacing={4} padding={{horizontal:18}}>
      <Menu buttonStyle="plain" label={<HStack spacing={4} frame={{height:44}} contentShape="rect">
        <Image systemName={oldest?"arrow.up":"arrow.down"} font={13}/>
        <Text font={14} lineLimit={1} fontWeight="semibold">{oldest?"最早发布":"最新发布"}</Text>
      </HStack>}>
        <Button title="最新发布" action={()=>setOldest(false)}/>
        <Button title="最早发布" action={()=>setOldest(true)}/>
      </Menu>
      <Spacer minLength={0}/>
      {(!loading||shown.length>0)&&<Text font={12} lineLimit={1} minScaleFactor={.8} foregroundStyle="secondaryLabel">{countLabel}</Text>}
      {preferDex&&kind==="烤肉"&&<Menu buttonStyle="plain" label={<HStack spacing={4} frame={{height:44}} contentShape="rect"><Text font={13} lineLimit={1}>{languages[lang]}</Text><Image systemName="chevron.down" font={11}/></HStack>}>
        {Object.keys(languages).map(k=><Button key={k} title={languages[k]} action={()=>{setLang(k);setLimit(step)}}/>)}
      </Menu>}
      {!!member&&refreshControl}
    </HStack>}
    {!preferDex&&<HStack padding={{horizontal:18}}>
      <Text font={12} foregroundStyle="secondaryLabel">{"已加载 "+shown.length+" 条"}</Text><Spacer/>
      {automatic&&!preferDex&&<Button buttonStyle="plain" action={()=>{seq.current++;setLoading(true);setLimit(8);setRound(n=>n+1)}}>
        <HStack spacing={4} padding={8} contentShape="rect"><Image systemName="shuffle" foregroundStyle={palette.blue}/><Text font={12}>换一批</Text></HStack>
      </Button>}
      <Button buttonStyle="plain" accessibilityLabel="刷新列表" action={()=>void reload(true)}>
        <ZStack frame={{width:44,height:44}} contentShape="rect">
          {loading?<ProgressView progressViewStyle="circular" controlSize="small" accessibilityLabel={"正在加载"+kind}/>:<Image systemName="arrow.clockwise" font={14} foregroundStyle={palette.blue}/>}
        </ZStack>
      </Button>
    </HStack>}
    {picking&&!member&&<VStack padding={{horizontal:18}}><ChannelPicker choices={choices} source={source} kind={kind} choose={choose}/></VStack>}
    {!picking&&!dex&&!local&&source==="精选" && !!contributing.length && <Text font={11} foregroundStyle="secondaryLabel" padding={{horizontal:14}} frame={{maxWidth:"infinity",alignment:"leading"}} lineLimit={2}>{contributing.join("  /  ")}</Text>}
    {!!member&&!preferDex&&!identifying&&<Text font="caption" foregroundStyle="secondaryLabel">{holodexKey()?"未匹配成员频道，仅显示搜索结果":"连接 Holodex 后可按时间浏览成员切片"}</Text>}
    {!!notice && <Text font="caption" foregroundStyle="secondaryLabel">{notice}</Text>}
    {!loading && !shown.length && !dex?.next && <VStack spacing={12} padding={20}>
      {!notice && <Text foregroundStyle="secondaryLabel">{term?"未找到相关"+kind:query?"未匹配当前列表":"这个来源暂无"+kind}</Text>}
      <Button title="重新加载" action={()=>void reload(true)}/>
      <Button title="在 YouTube 搜索" action={()=>{void Safari.openURL(kind==="烤肉"?searchURL(member||query||(source==="精选"?"":source)):yt+"/results?search_query="+encodeURIComponent(getOrg()+" "+(member||query||selected[0])+" "+kind))}}/>
    </VStack>}
    <LazyVGrid columns={[{size:{type:"adaptive",min:280},spacing:12,alignment:"top"}]} spacing={14}>
      {loading&&!shown.length?[0,1].map(i=><MediaSkeleton key={"skeleton"+i}/>):shown.slice(0,limit).map(v=><MediaTile watchVideo={viewer.play} key={v.id} v={v}/>)}
    </LazyVGrid>
    {byTime&&loading&&!!shown.length&&<ProgressView/>}
    {byTime&&!loading&&(shown.length>limit||!!dex?.next)&&<Button buttonStyle="plain" action={()=>{
      if(dex?.next&&shown.length<=limit)void reload(false,true)
      else setLimit(n=>shown.length-n<=step+5?shown.length:n+step)
    }}>
      <HStack spacing={6} frame={{maxWidth:"infinity",height:46}} background={palette.card} clipShape="capsule" contentShape="rect">
        <Text fontWeight="semibold">{(oldest?"加载更新的":"加载更早的")+(kind==="烤肉"?"切片":kind)}</Text><Image systemName="chevron.down" font={12}/>
      </HStack>
    </Button>}
    {!byTime&&shown.length<=limit&&!!dex?.next&&!loading&&<Button title="加载更多" buttonStyle="plain" padding={14} action={()=>void reload(false,true)}/>}
    {!byTime&&shown.length>limit && <Button buttonStyle="plain" action={()=>setLimit(n=>n+8)}>
      <HStack padding={12} glassEffect={glass}><Text fontWeight="semibold">加载更多</Text><Image systemName="chevron.down"/></HStack>
    </Button>}
  </VStack>
}
function Collabs({name,channelId}:{name:string,channelId?:string}){
  const viewer=useVideoSheet()
  const cursor=useRef(0)
  const [items,set]=useState<Collaboration[]>([]),[offset,next]=useState(0),[more,has]=useState(true)
  const [busy,wait]=useState(true),[error,fail]=useState(""),[round,retry]=useState(0)
  useEffect(()=>{
    const controller=new AbortController()
    const signal=controller.signal
    async function load(){
      fail("");wait(true)
      const channel=channelOK(channelId)?channelId:await identify(name,directory())
      if(signal.aborted)return
      if(!channel||!channelOK(channel)){fail("未找到成员频道");return}
      const data=await fetchDex<Row[]|{items:Row[],total:number}>("channels/"+channel+"/collabs?include=live_info&paginated=true&limit=25&offset="+offset,{signal})
      if(signal.aborted)return
      const rows=Array.isArray(data)?data:data.items
      const batch=collabRows(rows,channel)
      set(old=>[...new Map([...old,...batch].map(v=>[v.id,v])).values()])
      has(rows.length>0&&(Array.isArray(data)||data.total==null||offset+rows.length<data.total))
      cursor.current=offset+rows.length
    }
    void bounded(load(),memberWait).then(()=>{if(!signal.aborted)wait(false)},e=>{
      if(signal.aborted)return
      fail(listError(e));wait(false);controller.abort()
    })
    return ()=>controller.abort()
  },[name,channelId,offset,round])
  return <VStack sheet={viewer.sheet} spacing={12} padding={{bottom:20}}>
    {items.map(v=>v.announcement?<Button key={v.id} buttonStyle="plain" accessibilityLabel={"在 Holodex 查看预告 "+v.title} action={()=>void Safari.openURL(v.url)}>
      <HStack spacing={10} padding={12} frame={{maxWidth:"infinity",minHeight:82}} background="thinMaterial" clipShape={{type:"rect",cornerRadius:16}} contentShape="rect">
        <Image systemName="calendar" foregroundStyle="#3784FA" font={22} frame={{width:34}}/>
        <VStack alignment="leading" spacing={4} frame={{maxWidth:"infinity",alignment:"leading"}}>
          <Text font={13} foregroundStyle="#3784FA">{v.publishedAt||"时间待定"}</Text>
          <Text font={15} fontWeight="semibold" multilineTextAlignment="leading" lineLimit={2}>{v.title}</Text>
          {!!v.talent&&<Text font={12} lineLimit={1} foregroundStyle="secondaryLabel">{v.talent}</Text>}
        </VStack>
        <Image systemName="arrow.up.right" font={13} foregroundStyle="secondaryLabel"/>
      </HStack>
    </Button>:<MediaTile key={v.id} v={v} watchVideo={viewer.play}/>)}
    {busy?<ProgressView/>:error?<Button title={error+" · 重试"} action={()=>retry(n=>n+1)}/>:more?<Button title="加载更多联动" action={()=>next(cursor.current)}/>:!items.length?<Text>暂无联动</Text>:null}
  </VStack>
}
export function MemberLibrary({name,channelId}:{name:string,channelId?:string}){
  const [kind,select]=useState<Shelf|"联动">("回放")
  return <VStack spacing={8}>
    <HStack padding={{horizontal:18}}><CategoryBar options={holodexKey()?[...shelves,"联动"]:shelves} filter={kind} setFilter={v=>select(v as Shelf|"联动")}/></HStack>
    {kind==="联动"?<Collabs key={name} name={name} channelId={channelId}/>:<Library key={name+kind} member={name} channelId={channelId} kind={kind}/>}
  </VStack>
}

// One cursor per member and shelf. A short clip page must not stop the others.
type FollowSource={member:string,kind:Shelf,channel?:string,key:string}
type FollowPages=Record<string,Page>
function followSources(names:string[],scope:string,channels:Map<string,string>,dex:boolean){
  const kinds=shelves.filter(k=>scope==="全部"||scope===k)
  return names.flatMap(member=>kinds.map(kind=>{
    const channel=dex?channels.get(member):undefined
    const key=channel?orgKey("Holodex:")+channel+":"+kind+":zh:newest":dex?"unresolved:"+member:member
    return {member,kind,channel,key}
  }))
}
function mergeUpdates(sources:FollowSource[],results:FollowPages,query:string){
  const q=query.trim().toLowerCase(),items=new Map<string,Content>()
  for(const s of sources){
    for(const v of results[s.kind+"|"+s.key]?.items||[]){
      if(q&&![s.member,v.title,v.talent,v.topic,...(v.sourceNames||[])].join(" ").toLowerCase().includes(q))continue
      if(!items.has(v.id))items.set(v.id,v)
    }
  }
  return sortClips([...items.values()],false)
}
export function FollowUpdates({names,scope,query,refresh,play}:{names:string[],scope:string,query:string,refresh:number,play:(v:Content)=>void}){
  restore()
  const palette=usePalette()
  const dex=!!holodexKey()
  const roster=names.join("|")
  const channels=useMemo(()=>{
    const streams=cachedStreams(),ids=new Map<string,string>()
    for(const name of names){
      const id=memberChannel(name)?.id||streams.find(s=>s.talent===name)?.channel
      if(channelOK(id))ids.set(name,id)
    }
    return ids
  },[roster,dex])
  const sources=useMemo(()=>followSources(names,scope,channels,dex),[roster,scope,channels,dex])
  const [results,setResults]=useState<FollowPages>(()=>{
    const found:FollowPages={}
    for(const s of sources){
      const key=s.kind+"|"+s.key,p=pages.get(key)
      if(p)found[key]=p
    }
    return found
  })
  const [limit,show]=useState(12),[busy,wait]=useState(true),[failed,fail]=useState(0)
  const request=useRef<object>(),lastRefresh=useRef(refresh)
  const q=query.trim()
  const merged=useMemo(()=>mergeUpdates(sources,results,q),[results,sources,q])
  const more=sources.some(s=>!!results[s.kind+"|"+s.key]?.next)
  async function load(append=false,force=false){
    if(request.current)release(request.current)
    const owner=request.current={}
    const active=()=>request.current===owner
    wait(true);fail(0)
    const pending=sources.filter(s=>!append||!!results[s.kind+"|"+s.key]?.next).map(s=>({...s}))
    let missing=0
    if(dex&&pending.some(s=>!s.channel)){
      const roster=await refreshChannels().catch(()=>directory())
      if(!active())return
      for(const name of new Set(pending.filter(s=>!s.channel).map(s=>s.member))){
        if(!active())return
        const id=await identify(name,roster).catch(()=>undefined)
        if(channelOK(id))for(const s of pending)if(s.member===name)s.channel=id
      }
    }
    async function worker(){
      while(active()&&pending.length){
        const s=pending.shift()!
        if(!s.channel&&(!isHolo()||dex||s.kind==="烤肉")){missing++;continue}
        const key=s.kind+"|"+s.key
        try{
          const name=s.channel?orgKey("Holodex:")+s.channel+":"+s.kind+":zh:newest":s.key
          const row=await page(s.kind,name,force,owner,s.channel?{channel:s.channel,lang:"zh"}:undefined,append,append?results[key]:undefined)
          if(!active())return
          setResults(prev=>({...prev,[key]:row}))
        }catch{missing++}
      }
    }
    await Promise.all([worker(),worker()])
    if(active()){wait(false);fail(missing)}
  }
  useEffect(()=>{
    const force=lastRefresh.current!==refresh
    lastRefresh.current=refresh
    void load(false,force)
    return ()=>{if(request.current)release(request.current);request.current=undefined}
  },[sources,refresh])
  useEffect(()=>show(12),[q,scope])
  return <VStack spacing={10}>
    <HStack spacing={7} padding={{horizontal:18,top:5}}>
      <Image systemName="play.rectangle.fill" foregroundStyle={palette.blue} font={16}/>
      <Text font={17} fontWeight="bold">{scope==="全部"?"近期作品":scope==="烤肉"?"中文烤肉":scope}</Text>
      <Spacer/>
      {busy?<ProgressView/>:<Text font={12} foregroundStyle="secondaryLabel">{merged.length?"已加载 "+merged.length+" 条":""}</Text>}
    </HStack>
    <LazyVGrid columns={[{size:{type:"adaptive",min:280},spacing:12,alignment:"top"}]} spacing={14}>
      {busy&&!merged.length?<MediaSkeleton/>:merged.slice(0,limit).map(v=><MediaTile key={v.id} v={v} watchVideo={play} showKind/>)}
    </LazyVGrid>
    {!busy&&!!failed&&<Button title={dex?"部分作品未载入，点按重试":"部分作品不可用，请检查数据源"} action={()=>void load(false,true)}/>}
    {!busy&&!failed&&!merged.length&&<Text padding={14} foregroundStyle="secondaryLabel">{q?"已加载的作品中没有匹配结果":"暂未找到相关作品"}</Text>}
    {!busy&&(merged.length>limit||more)&&<Button title={merged.length>limit?"显示更多":"加载更早的作品"} buttonStyle="plain" padding={14} action={()=>{
      if(merged.length>limit)show(n=>n+12)
      else {show(n=>n+12);void load(true)}
    }}/>}
  </VStack>
}
