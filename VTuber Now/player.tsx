import {YouTubeIcon} from "./channelInfo"
import {LiveChat} from "./liveChat"
import {MemberRoute,CreditLink,type Credit} from "./memberRoute"
import {dex,dexKey,reason} from "./dexClient"
import {holodexLinks,orderedLinks,type LinkedVideo,type VideoLinks} from "./relations"
import {DragGesture,createContext,useContext,ZStack,NavigationStack,Menu,Button,Divider,GeometryReader,HStack,Image,ProgressView,ScrollView,Spacer,Text,VStack,useEffect,useRef,useState} from "scripting"
import {MediaStage,mediaTarget,directVideo} from "./stage"

import {recordWatch} from "./data"
import type {Stream} from "./types"

export type Video={url?:string,channel?:string,avatar?:string,uncertain?:boolean,id:string,title:string,talent?:string,author?:string,type?:string,clip?:boolean,kind?:string,isLive?:boolean,seconds?:number,end?:number}
// Keep public metadata and positions only for this run. Never cache media or credentials.
const policy={fresh:300000,changing:45000,stale:1800000,entries:48,rows:1500,positions:100}
const positions=new Map<string,number>()
const relations=new Map<string,{at:number,rows:LinkedVideo[]}>()
const pending=new Map<string,Promise<LinkedVideo[]>>()
const relationKey=(v:LinkedVideo)=>(v.clip?"clip:":"source:")+v.id
export function cachedRelations(v:LinkedVideo){
  const hit=relations.get(relationKey(v))
  if(!hit||Date.now()-hit.at>=policy.stale)return
  return hit
}
export function readRelations(v:LinkedVideo,force=false){
  const key=relationKey(v),hit=cachedRelations(v)
  const ttl=v.kind==="stream"||!hit?.rows.length||hit.rows.some(r=>r.kind==="stream")?policy.changing:policy.fresh
  const job=pending.get(key)
  if(job)return job
  if(!force&&hit&&Date.now()-hit.at<ttl)return Promise.resolve(hit.rows)
  const request=dex<VideoLinks>("videos/"+v.id+"?include=clips,sources,description,live_info").then(detail=>{
    const rows=holodexLinks(v,detail)
    relations.delete(key)
    if(rows.length<=policy.rows){
      relations.set(key,{at:Date.now(),rows})
      let total=0
      for(const entry of relations.values())total+=entry.rows.length
      for(const [id,entry] of relations){
        if(total<=policy.rows&&relations.size<=policy.entries)break
        total-=entry.rows.length
        relations.delete(id)
      }
    }
    return rows
  }).finally(()=>pending.delete(key))
  pending.set(key,request)
  return request
}
export function rememberPosition(v:Video,seconds:number){
  if(liveEdge(v)||v.end!==undefined)return
  positions.delete(v.id)
  if(Number.isFinite(seconds)&&seconds>=3)positions.set(v.id,Math.floor(seconds))
  if(positions.size>policy.positions)positions.delete(positions.keys().next().value!)
}
export function resumeVideo(v:Video):Video{
  if(liveEdge(v)||v.seconds!==undefined||v.end!==undefined)return v
  const seconds=positions.get(v.id)
  return seconds?{...v,seconds}:v
}
// NavigationStack hides the previous page. Each visible page owns its own sheet.
// Descendant profiles and related pages reuse the current media surface.
export const PlaybackContext=createContext<{play?:(video:Video)=>void}>()
export function useVideoSheet(){
  const viewer=useContext(PlaybackContext)
  const [entry,set]=useState<{video:Video,key:number,request:number}>()
  const serial=useRef(0)
  const active=useRef<number>()
  function play(video:Video){
    if(viewer?.play){viewer.play(video);return}
    const request=++serial.current
    // A tap behind the compact sheet belongs to this same navigation stack.
    const key=active.current??request
    active.current=key
    set({video,key,request})
  }
  function close(){
    if(!entry||entry.key!==active.current)return
    active.current=undefined
    set(undefined)
  }
  const sheet={isPresented:!!entry,onChanged:(open:boolean)=>{if(!open)close()},
    content:entry?<Viewer key={entry.key} request={entry.request} video={entry.video} close={close}/>:<VStack/>}
  function watch(s:Stream){
    play({...s,kind:"stream"})
  }
  return {sheet,watch,play}
}
function liveEdge(v:Video){
  return !!v.isLive||v.type==="live"||v.type==="upcoming"||v.kind==="stream"
}
export function videoTarget(v:Video){return liveEdge(v)?mediaTarget(v.id):mediaTarget(v.id,v.seconds,v.end)}
export function moveVideo(stack:Video[],target:Video,position:number){
  const current=stack[stack.length-1]
  if(current.id===target.id&&target.seconds===undefined&&target.end===current.end)return stack
  const seconds=liveEdge(current)?undefined:position??current.seconds
  return [...stack.slice(-12,-1),{...current,seconds},target]
}
function Viewer({video,close,request}:{video:Video,close:()=>void,request?:number}){
  const [stack,setStack]=useState(()=>[resumeVideo(video)])
  const v=stack[stack.length-1],clip=v.clip??(v.type==="clip")
  const pos=useRef(v.seconds??0)
  // Keep signed URLs only while this viewer is open. Never share them or use them as keys.
  const sources=useRef(new Map<string,string>())
  const [revision,bump]=useState(0)
  const source=sources.current.get(v.id)??directVideo(v.url)
  async function changeSource(){
    const entry=await Dialog.prompt({title:"视频直链",message:"仅在本次播放窗口内使用。支持 HTTPS 的 M3U8、MP4、MOV 和 M4V。",placeholder:"https://…",confirmLabel:"播放",cancelLabel:"取消"})
    if(entry===null)return
    const url=directVideo(entry)
    if(!url){await Dialog.alert("请输入视频文件或 HLS 直链，不能使用网页地址");return}
    sources.current.set(v.id,url)
    bump(n=>n+1)
  }
  function external(){
    const target=videoTarget({...v,seconds:pos.current})
    if(target)void Safari.openURL(target.url).catch(()=>false).then(ok=>{if(!ok)void Dialog.alert("未能打开 YouTube")})
  }
  const profiles=useRef<(Credit|undefined)[]>([])
  function previousVideo(){
    if(profile){showProfile(undefined);return}
    if(stack.length<2)return
    const trail=stack.slice(0,-1)
    pos.current=trail[trail.length-1].seconds??0
    showProfile(profiles.current.pop())
    setStack(trail)
  }
  function go(next:Video){
    const origin=profile
    showProfile(undefined)
    if(next.id===v.id&&(next.seconds===undefined||next.seconds===v.seconds)&&next.end===v.end)return
    const trail=moveVideo(stack,resumeVideo(next),pos.current)
    profiles.current=[...profiles.current,origin].slice(-(trail.length-1))
    pos.current=trail[trail.length-1].seconds??0
    setStack(trail)
  }
  const [profile,showProfile]=useState<Credit>()
  const author=v.talent||v.author
  const previous=stack[stack.length-2]
  // The host may select the shortest stop when its list changes.
  // Offer one height at a time and only change it on explicit actions.
  const [compact,resize]=useState(false)
  const compactHeight=322
  // Animate the explicit target only. Geometry changes during the slide must
  // not restart the transition or move the player a second time.
  const slide={animation:Animation.snappy({duration:0.32,extraBounce:0}),value:compact}
  const fadePanel={animation:Animation.easeOut(0.22),value:compact}
  const panelTravel=10
  const handled=useRef(request)
  useEffect(()=>{
    if(handled.current===request)return
    handled.current=request
    resize(false)
    go(video)
  },[request])
  const layout=(width:number,height:number)=>{
    const progress=Math.min(1,Math.max(0,(height-compactHeight)/180))
    const videoHeight=Math.min(Math.max(202,width*9/16),height-94)
    return <VStack spacing={0} frame={{width,height}} background="systemBackground" foregroundStyle="label"
      simultaneousGesture={Device.isMac?undefined:DragGesture({minDistance:12,coordinateSpace:"local"})
        .onEnded(({startLocation,translation})=>{
          // Leave vertical scrolling in chat and related lists alone.
          if(startLocation.y>videoHeight+50)return
          const {width:dx,height:dy}=translation
          if(Math.abs(dy)<42||Math.abs(dy)<Math.abs(dx)*1.4)return
          if(compact?dy<0:dy>0)resize(!compact)
        })}>
    <MediaStage key={v.id+":"+stack.length+":"+v.seconds+":"+v.end+":"+revision}
      live={liveEdge(v)} id={v.id} source={source} start={pos.current} end={v.end} height={videoHeight}
      change={()=>void changeSource()}
      onStart={()=>recordWatch(author||v.title,liveEdge(v)?"stream":clip?"clip":v.type==="replay"||v.kind==="replay"?"replay":"video")}
      onPosition={s=>{pos.current=s;rememberPosition(v,s)}}
      onEnd={()=>{pos.current=0;if(!liveEdge(v)&&v.end===undefined)positions.delete(v.id)}}/>
    <HStack spacing={2} padding={{horizontal:8}} frame={{height:50}}>
      {(profile||previous)&&<Button buttonStyle="plain" accessibilityLabel={profile?"返回视频":profiles.current[profiles.current.length-1]?"返回成员主页":"返回上个视频"} action={previousVideo}><Image systemName="chevron.left" frame={{width:44,height:44}} contentShape="rect"/></Button>}
      {author&&!v.uncertain&&!profile?<Button buttonStyle="plain" accessibilityLabel={author+" 的主页"} action={()=>showProfile({name:author,video:v.id,channelId:v.channel,avatar:v.avatar,clip})}>
        <HStack frame={{height:44}} spacing={3} contentShape="rect"><Text font={15} fontWeight="semibold" lineLimit={1} minScaleFactor={.85}>{author}</Text><Image systemName="chevron.right" font={11}/></HStack>
      </Button>:<Text lineLimit={1} font={14}>{profile?.name||"VTuber Now"}</Text>}<Spacer/>
      <Button buttonStyle="plain" accessibilityLabel="在 YouTube 打开" action={external}>
        <VStack frame={{width:44,height:44}} contentShape="rect"><YouTubeIcon/></VStack>
      </Button>
      <Menu buttonStyle="plain" label={<Image systemName="ellipsis" frame={{width:44,height:44}} contentShape="rect" accessibilityLabel="视频选项"/>}>
        {!Device.isMac&&<Button title={compact?"展开视频":"收起视频"} systemImage={compact?"chevron.up":"chevron.down"} action={()=>resize(!compact)}/>}
        <Button title="重新加载视频" systemImage="arrow.clockwise" action={()=>bump(n=>n+1)}/>
        <Button title={source?"更换视频直链":"添加视频直链"} systemImage="link" action={()=>void changeSource()}/>
        {!!source&&<Button title="切回 YouTube 播放" systemImage="play.rectangle" action={()=>{sources.current.set(v.id,"");bump(n=>n+1)}}/>}
      </Menu>
      <Button buttonStyle="plain" accessibilityLabel="分享视频" action={()=>void ShareSheet.present(["https://holodex.net/watch/"+v.id])}><Image systemName="square.and.arrow.up" frame={{width:44,height:44}} contentShape="rect"/></Button>
      <Button buttonStyle="plain" accessibilityLabel="关闭" action={close}><Image systemName="xmark" fontWeight="semibold" frame={{width:44,height:44}} contentShape="rect"/></Button>
    </HStack>
    <ZStack frame={{maxWidth:"infinity",maxHeight:"infinity"}} clipped>
      <Text font={14} fontWeight="semibold" lineLimit={1} padding={{horizontal:14}}
        opacity={compact?1:0} offset={{x:0,y:compact?0:-panelTravel}} animation={fadePanel}
        accessibilityHidden={!compact} allowsHitTesting={false}>{v.title}</Text>
    <VStack spacing={0} frame={{maxWidth:"infinity",maxHeight:"infinity"}} clipped
      opacity={compact?0:1} offset={{x:0,y:compact?panelTravel:0}} animation={fadePanel}
      accessibilityHidden={compact||progress<.5} allowsHitTesting={!compact&&progress>=.5}>
    <PlaybackContext.Provider value={{play:go}}><NavigationStack key={v.id+(profile?":profile":":links")}>
      {profile?<MemberRoute {...profile}/>:(v.isLive===true||v.type==="live")&&videoTarget(v)?
        <LivePanel key={v.id} v={v} expanded={!compact&&progress>=.5} go={go}/>:<Links key={v.id} v={v} clip={clip} go={go}/>}
    </NavigationStack></PlaybackContext.Provider>
    </VStack>
    </ZStack>
  </VStack>
  }
  return Device.isMac?layout(412,580):<GeometryReader presentationDetents={compact?[compactHeight]:["large"]}
    interactiveDismissDisabled={!compact} presentationDragIndicator="hidden" presentationContentInteraction="scrolls" animation={slide}
    presentationBackgroundInteraction={compact?{enabledUpThrough:compactHeight}:"disabled"}>{g=>layout(g.size.width,g.size.height)}</GeometryReader>
}

// Let the sheet settle before starting chat. Keep short reversals local.
const panelTiming={start:320,retain:8000,fade:.16}
function useWarmPanel(visible:boolean,delay:number){
  const [mounted,mount]=useState(false)
  useEffect(()=>{
    if(visible===mounted)return
    const timer=setTimeout(()=>mount(visible),visible?delay:panelTiming.retain)
    return ()=>clearTimeout(timer)
  },[visible,mounted,delay])
  return mounted
}
function LivePanel({v,expanded,go}:{v:Video,expanded:boolean,go:(video:Video)=>void}){
  const [clips,select]=useState(false)
  const chat=useWarmPanel(expanded&&!clips,panelTiming.start)
  const showLinks=useWarmPanel(expanded&&clips,0)
  const fade={animation:Animation.easeOut(panelTiming.fade),value:clips}
  return <VStack spacing={0} frame={{maxWidth:"infinity",maxHeight:"infinity",alignment:"top"}}>
    <Text font={16} fontWeight="semibold" lineLimit={2} multilineTextAlignment="leading"
      frame={{maxWidth:"infinity",alignment:"leading"}} padding={{horizontal:14,bottom:6}}>{v.title}</Text>
    <HStack spacing={20} padding={{horizontal:14}}>
      {["直播弹幕","关联切片"].map((title,i)=>{
        const picked=clips===(i===1)
        return <Button key={title} buttonStyle="plain" action={()=>select(i===1)}>
          <VStack spacing={0} contentShape="rect">
            <Text font={15} fontWeight="semibold" foregroundStyle={picked?"systemBlue":"secondaryLabel"} frame={{height:41}}>{title}</Text>
            <VStack frame={{width:24,height:3}} background="systemBlue" clipShape="capsule" opacity={picked?1:0} animation={fade}/>
          </VStack>
        </Button>
      })}
      <Spacer/>
    </HStack>
    <Divider/>
    <ZStack frame={{maxWidth:"infinity",maxHeight:"infinity"}} clipped>
      <VStack frame={{maxWidth:"infinity",maxHeight:"infinity"}} opacity={clips?0:1}
        animation={fade} allowsHitTesting={!clips} accessibilityHidden={clips}>
        {chat?<LiveChat key={v.id} id={v.id}/>:expanded&&!clips?<ProgressView/>:null}
      </VStack>
      <VStack frame={{maxWidth:"infinity",maxHeight:"infinity"}} opacity={clips?1:0}
        animation={fade} allowsHitTesting={clips} accessibilityHidden={!clips}>
        {showLinks&&<Links v={v} clip={false} go={go} embedded/>}
      </VStack>
    </ZStack>
  </VStack>
}

// Keep relation fetches and language changes local to the list.
function Links({v,clip,go,embedded}:{embedded?:boolean,v:Video,clip:boolean,go:(video:Video)=>void}){
  const item:LinkedVideo={id:v.id,title:v.title,author:v.author||v.talent||"",kind:liveEdge(v)?"stream":undefined,clip}
  function sorted(rows:LinkedVideo[]){
    const links=orderedLinks(rows,false)
    return clip?links:links.sort((a,b)=>Number(b.lang==="zh")-Number(a.lang==="zh"))
  }
  const [rows,setRows]=useState<LinkedVideo[]>(()=>sorted(cachedRelations(item)?.rows||[]))
  const [loading,busy]=useState(!rows.length)
  const [error,fail]=useState(""),[round,retry]=useState(0),[limit,more]=useState(8)
  const [all,languages]=useState(false)
  const chinese=rows.filter(r=>r.lang==="zh")
  const shown=!clip&&!all&&chinese.length?chinese:rows
  useEffect(()=>{
    if(!dexKey()||!videoTarget(v)){busy(false);return}
    let active=true
    busy(!rows.length);fail("")
    readRelations(item,round>0).then(links=>{
      if(active)setRows(sorted(links))
    }).catch(e=>{if(active)fail(reason(e)+(rows.length?"，已保留缓存":""))}).finally(()=>{if(active)busy(false)})
    return ()=>{active=false}
  },[v.id,round])
  return <ScrollView frame={{maxWidth:"infinity",maxHeight:"infinity"}}>
      <VStack alignment="leading" spacing={12} padding={14} frame={{maxWidth:"infinity",alignment:"leading"}}>
        {!embedded&&<Text multilineTextAlignment="leading" font={17} fontWeight="bold">{v.title}</Text>}
        {!embedded&&<Divider/>}
        <HStack spacing={6} frame={{minHeight:44}}><Text fontWeight="bold" font={16}>{embedded?"切片":clip?"原片":"关联烤肉"}</Text>
          {!!rows.length&&<Text foregroundStyle="systemBlue" font={14}>{shown.length}</Text>}<Spacer/>
          {!clip&&chinese.length>0&&chinese.length<rows.length&&<Button buttonStyle="plain" accessibilityLabel="切换切片语言" action={()=>{languages(!all);more(8)}}>
            <Text font={13} lineLimit={1} minScaleFactor={.8} foregroundStyle="systemBlue" frame={{height:44}} contentShape="rect">{all?"只看中文":"全部语言 ("+rows.length+")"}</Text>
          </Button>}
          {loading&&<ProgressView/>}
        </HStack>
        {!!error&&<Button buttonStyle="plain" title={error+" · 重试"} action={()=>retry(n=>n+1)}/>}
        {!loading&&!error&&!rows.length&&<Text font={14} foregroundStyle="secondaryLabel">{!dexKey()?"请在数据源设置中连接 Holodex":clip?"暂未收录原片":"暂未收录切片"}</Text>}
        {shown.slice(0,limit).map(r=><HStack key={r.id} spacing={10} frame={{maxWidth:"infinity",minHeight:68}}><Button buttonStyle="plain" accessibilityLabel={(clip?"播放原片 ":"播放烤肉 ")+r.title} action={()=>go(r)}>

            <Image imageUrl={"https://i.ytimg.com/vi/"+r.id+"/mqdefault.jpg"} resizable scaleToFill frame={{width:108,height:61}} clipped clipShape={{type:"rect",cornerRadius:8}}/>
          </Button>
            <VStack spacing={2} alignment="leading" frame={{maxWidth:"infinity",alignment:"leading"}}>
              <Button buttonStyle="plain" action={()=>go(r)}><Text frame={{maxWidth:"infinity",minHeight:30,alignment:"leading"}} contentShape="rect" font={14} lineLimit={2} fontWeight="semibold" multilineTextAlignment="leading">{r.title}</Text></Button>
              {!!r.author&&<CreditLink credit={{name:r.author,video:r.id,channelId:r.channel,avatar:r.avatar,clip:r.clip}} meta={[r.lang==="zh"?"中文":r.lang,r.date?.slice(0,10)].filter(Boolean).join(" · ")}/>}
            </VStack>
          </HStack>)}
        {shown.length>limit&&<Button title="显示更多" action={()=>more(n=>n+12)}/>}
      </VStack>
    </ScrollView>
}
