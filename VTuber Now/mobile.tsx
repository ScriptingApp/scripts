import {MemberRoute} from "./memberRoute"
import { RelatedLink } from "./related"
import {NamespaceReader,AppEvents,DragGesture,useEffect,useMemo,useRef,Button, RoundedRectangle, ScrollView, HStack, Image, NavigationLink, Spacer, Text, VStack, ZStack, Widget, useState, useColorScheme, type VirtualNode} from "scripting"
import {loadFollowed,saveFollowed} from "./data"
import {Avatar} from "./panel"
import type {Stream} from "./types"
import {day} from "./schedule"

// Adapted dimensions and color tokens from Miuix Card, NavigationBar and Colors.
// Compose isn't loaded by Scripting. The host supplies the glass compositor.
export const glass = parseInt(Device.systemVersion,10)>=26
export function usePalette(){
  const dark=useColorScheme()==="dark"
  return {blue:dark?"#66ADFF" as const:"#3482FF" as const,
    surface:dark?"#000000" as const:"#F2F2F5" as const,
    card:dark?"#191D26" as const:"#FFFFFF" as const}
}
const tabs=[["首页","house.fill"],["关注","heart.fill"],["成员","person.2.fill"]]
// Drag the stationary selected button, never the moving shape. Only release changes pages.
function usePillDrag(index:number,count:number,cell:number,select:(i:number)=>void){
  const [x,move]=useState<number|undefined>()
  const commit=useRef(select)
  commit.current=select
  const revision=useRef(0)
  const active=useRef(false)
  const signature=index+"-"+count+"-"+cell
  const current=useRef(signature)
  current.current=signature
  function settle(){
    active.current=false
    revision.current++
    move(undefined)
  }
  useEffect(()=>{
    if(active.current)settle()
    const scene=AppEvents?.scenePhase
    const cancel=(phase:string)=>{if(phase!=="active"&&active.current)settle()}
    scene?.addListener(cancel)
    return ()=>scene?.removeListener(cancel)
  },[signature])
  const gesture=useMemo(()=>{
    const position=(dx:number)=>Math.max(0,Math.min((count-1)*cell,index*cell+dx))
    return DragGesture({minDistance:3,coordinateSpace:"global"})
      .onChanged(({translation})=>{
        if(current.current!==signature)return
        if(!active.current&&Math.abs(translation.width)<Math.abs(translation.height))return
        active.current=true
        move(position(translation.width))
      })
      .onEnded(({translation})=>{
        if(!active.current||current.current!==signature)return
        const target=Math.round(position(translation.width)/cell)
        settle()
        if(target!==index&&Math.abs(translation.height)<72)commit.current(target)
      })
  },[signature])
  // The animation key stays fixed during tracking, including direction changes.
  const offset=x??index*cell
  return {gesture,offset,preview:Math.round(offset/cell),dragging:x!==undefined,
    snap:{animation:Animation.easeOut?.(.15)??Animation.snappy({duration:.15}),value:index+":"+revision.current}}
}

export function Dock({tab,select,compact,width}:{width:number,compact:boolean,tab:number,select:(i:number)=>void}){
  const cell=Math.floor(width/tabs.length),height=compact?48:57
  const drag=usePillDrag(tab,tabs.length,cell,select)
  const pill=Math.min(82,Math.round(cell*.78)),inset=(cell-pill)/2
  // Only move the highlight. Keep the material and all hit targets stationary.
  return <ZStack alignment="leading" frame={{width:cell*tabs.length,height}} background={glass?"clear":"regularMaterial"} clipShape="capsule" glassEffect={glass}>
    <RoundedRectangle cornerRadius={height/2} fill="#85858D" opacity={drag.dragging?.24:.16} frame={{width:pill,height:height-(drag.dragging?6:10)}}
      offset={{x:drag.offset+inset,y:0}} animation={drag.snap} allowsHitTesting={false}/>
    <HStack spacing={0}>
      {tabs.map(([label,icon],i)=><Button key={label} buttonStyle="plain" accessibilityLabel={label} highPriorityGesture={tab===i?drag.gesture:undefined} action={()=>select(i)} contentShape="rect">
        <ZStack contentShape="rect" frame={{width:cell,height}}>
          <RoundedRectangle cornerRadius={0} fill="#FFFFFF04" frame={{width:cell,height}}/>
          <VStack spacing={2}>
            <Image systemName={icon} font={19} foregroundStyle={drag.preview===i?"#007AFF":"label"}/>
            {!compact && <Text font={11} fontWeight="semibold" foregroundStyle={drag.preview===i?"#007AFF":"label"}>{label}</Text>}
          </VStack>
        </ZStack>
      </Button>)}
    </HStack>
  </ZStack>
}
// Keep list and menu thumbnails small. Only wide cards request a larger image.
export function VideoCover({id,url}:{id:string,url:string}){
  const [failed,mark]=useState("")
  const large=/^[\w-]{11}$/.test(id)&&url==="https://i.ytimg.com/vi/"+id+"/mqdefault.jpg"&&failed!==id
  const src=large?"https://i.ytimg.com/vi/"+id+"/maxresdefault.jpg":url
  return <Image key={src} imageUrl={src} resizable aspectRatio={{value:16/9,contentMode:"fit"}} frame={{maxWidth:"infinity"}}
    placeholder={<RoundedRectangle cornerRadius={0} fill="#162239" aspectRatio={{value:16/9,contentMode:"fit"}} frame={{maxWidth:"infinity"}}/>}
    onError={()=>{if(large)mark(id)}}/>
}

function untilStart(s:Stream,when:string){
  if(!s.start)return when+" 开播"
  const m=Math.ceil((s.start-Date.now())/60000)
  if(m<=0)return "等待开播"
  if(m<60)return m+" 分钟后开播"
  if(m>=1440)return Math.floor(m/1440)+" 天后开播"
  return Math.floor(m/60)+" 小时"+(m%60?" "+m%60+" 分":"")+"后开播"
}
function duration(s:Stream){
  if(!s.start) return s.time+" 开播"
  const m=Math.max(0,Math.floor((Date.now()-s.start)/60000))
  return m<1?"刚刚开播":m<60?"已播 "+m+" 分钟":"已播 "+Math.floor(m/60)+" 小时 "+m%60+" 分"
}

export function LiveRail({items,compact}:{items:Stream[],compact:boolean}){
  const palette=usePalette()
  const live=items.filter(s=>s.isLive)
  return <ScrollView axes="horizontal" scrollIndicator="hidden">
    <HStack spacing={10} padding={{horizontal:1,vertical:2}}>
      {live.map(s=><NavigationLink key={s.id} destination={<MemberRoute name={s.talent} channelId={s.channel} avatar={s.avatar}/>} buttonStyle="plain" accessibilityLabel={s.talent+" 的主页"}>
        <VStack spacing={5} frame={{width:compact?41:60}}>
          <ZStack alignment="bottomTrailing">
            <ZStack padding={2} background={{colors:["#32D7F6","#4B75FF","#9F62FF"],startPoint:{x:0,y:0},endPoint:{x:1,y:1}}} clipShape="circle">
              <ZStack padding={2} background={palette.card} clipShape="circle"><Avatar s={s} size={compact?32:44}/></ZStack>
            </ZStack>
            <Image systemName="waveform" font={10} fontWeight="bold" foregroundStyle="white" frame={{width:compact?14:18,height:compact?14:18}} background="#F52F59" clipShape="circle"/>
          </ZStack>
          {!compact && <Text font={11} fontWeight="medium" lineLimit={1}>{s.talent}</Text>}
        </VStack>
      </NavigationLink>)}
    </HStack>
  </ScrollView>
}

// A namespace per card keeps repeated videos in separate feeds independent.
export function VideoLink({id,label,detail,children}:{id:string,label:string,detail:VirtualNode,children:VirtualNode}){
  const zoom=!Device.isMac&&parseInt(Device.systemVersion,10)>=18
  return <NamespaceReader>{namespace=>
    <NavigationLink accessibilityLabel={label} buttonStyle="plain" destination={
      <VStack spacing={0} frame={{maxWidth:"infinity",maxHeight:"infinity"}}
        toolbarVisibility={{visibility:"visible",bars:["navigationBar"]}}
        navigationTransition={zoom?{type:"zoom",sourceID:id,namespace}:"automatic"}>
        {detail}
      </VStack>}>
      <ZStack matchedTransitionSource={zoom?{id,namespace}:undefined} contentShape="rect">{children}</ZStack>
    </NavigationLink>
  }</NamespaceReader>
}

export function VideoCard({watch,s,changed,detail,compact,following,artist}:{watch:(s:Stream)=>void,artist?:VirtualNode,following:boolean,compact:boolean,s:Stream,changed:()=>void,detail:VirtualNode}){
  const palette=usePalette()
  const when=(s.day===day(Date.now())?"今天":s.day)+" "+s.time
  function toggle(){
    const old=loadFollowed()
    saveFollowed(old.includes(s.talent)?old.filter(n=>n!==s.talent):[...old,s.talent],s.talent,s.channel)
    Widget.reloadAll()
    changed()
  }
  return <VStack spacing={0} background={palette.card} clipShape={{type:"rect",cornerRadius:16,style:"continuous"}}>
    <VideoLink id={s.id} label={"查看详情 "+(s.title||s.talent)} detail={detail}>
      <ZStack alignment="bottomTrailing" background="#162239">
        <VideoCover id={s.id} url={s.thumbnail}/>
        <HStack spacing={5} padding={{horizontal:9,vertical:5}} background={s.isLive?"#E92450":"#111827DA"} clipShape="capsule" offset={{x:-10,y:-10}}>
          <Image systemName={s.isLive?"dot.radiowaves.left.and.right":"clock.fill"} font={11} foregroundStyle="white"/>
          <Text font={11} fontWeight="bold" foregroundStyle="white">{s.isLive?(s.viewers!=null?"直播 · "+String(s.viewers).replace(/\B(?=(\d{3})+(?!\d))/g,",")+" 人观看":"直播"):when}</Text>
        </HStack>
      </ZStack>
    </VideoLink>
    <VStack alignment="leading" spacing={9} padding={{horizontal:18,vertical:13}} frame={{maxWidth:"infinity",alignment:"leading"}}>
      {!!s.topic&&!(s.title||"").toLowerCase().includes(s.topic.replace(/_/g," ").toLowerCase())&&<Text font={12} fontWeight="semibold" foregroundStyle={palette.blue} lineLimit={1}>{s.topic.replace(/_/g," ")}</Text>}
      <VideoLink id={s.id} label={"查看详情 "+s.title} detail={detail}>
        <Text font={compact?15:16} fontWeight="bold" lineLimit={2} multilineTextAlignment="leading" frame={{maxWidth:"infinity",minHeight:32,alignment:"leading"}} contentShape="rect">{s.title || s.talent+(s.isLive?" 正在直播":" 的直播预告")}</Text>
      </VideoLink>
      <HStack spacing={8}>
      <NavigationLink buttonStyle="plain" accessibilityLabel={s.talent+" 的频道"} destination={artist||detail}>
        <HStack spacing={8} frame={{maxWidth:"infinity",minHeight:44}} contentShape="rect">
        <Avatar s={s} size={compact?34:38}/>
      <VStack alignment="leading" spacing={2} frame={{maxWidth:"infinity",alignment:"leading"}}>
        <Text font={14} fontWeight="semibold" lineLimit={1}>{s.talent}</Text>
        <Text font={12} foregroundStyle="secondaryLabel" lineLimit={1}>{s.isLive?duration(s):untilStart(s,when)}</Text>
      </VStack>
        </HStack>
      </NavigationLink>
      <Button buttonStyle="plain" accessibilityLabel={(following?"取消关注":"关注")+s.talent} action={toggle}>
        <Image systemName={following?"heart.fill":"heart"} contentTransition="symbolEffectReplace" scaleEffect={following?1.13:1} animation={{animation:Animation.snappy({duration:0.22,extraBounce:0.16}),value:following}} foregroundStyle={following?"#F13457":"secondaryLabel"} font={16} frame={{width:40,height:44}} contentShape="rect"/>
      </Button>
      <RelatedLink video={s} inline/>
      <Button buttonStyle="plain" accessibilityLabel="直接播放" action={()=>watch(s)}><Image systemName="play.fill" font={16} frame={{width:40,height:44}} contentShape="rect"/></Button>
      </HStack>
    </VStack>
  </VStack>
}


export function CategoryBar({options,filter,setFilter,narrow=false,home=false}:{
  options:string[],filter:string,setFilter:(s:string)=>void,narrow?:boolean,home?:boolean
}){
  const labels=options.map(k=>k==="直播中"?"直播":k==="全部"&&home?"首页":k)
  const cell=(narrow?49:54)+(labels.some(label=>label.length>2)?14:0)
  const index=options.indexOf(filter)
  const drag=usePillDrag(index,options.length,cell,i=>setFilter(options[i]))
  return <ScrollView axes="horizontal" scrollIndicator="hidden">
    <ZStack alignment="leading">
      {index>=0&&<RoundedRectangle cornerRadius={17} fill="#85858D" opacity={drag.dragging?.24:.16}
        frame={{width:cell-2,height:drag.dragging?38:34}} offset={{x:drag.offset+1,y:0}}
        animation={drag.snap} allowsHitTesting={false}/>}
      <HStack spacing={0}>
        {options.map((k,i)=><Button key={k} buttonStyle="plain" highPriorityGesture={i===index?drag.gesture:undefined} action={()=>{if(k!==filter)setFilter(k)}}>
          <Text font={narrow?14:15} fontWeight="bold" lineLimit={1} foregroundStyle="label"
            frame={{width:cell,height:44}} contentShape="rect">{labels[i]}</Text>
        </Button>)}
      </HStack>
    </ZStack>
  </ScrollView>
}
