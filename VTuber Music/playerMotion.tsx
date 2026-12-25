import {Picture} from "./picture"
import {AppEvents,DragGesture,HStack,ProgressView,Image,RoundedRectangle,Text,VStack,ZStack,useMemo,useRef,useState,useEffect,type VirtualNode} from "scripting"

const motion={minStep:.5,threshold:10,projection:.17,commit:.37,snap:.26,handle:56,bar:54,drawer:68}
const clamp=(v:number)=>Math.max(0,Math.min(1,v))
const mix=(from:number,to:number,p:number)=>from+(to-from)*p

// Work in screen points. An upward flick opens, a downward flick closes.
// Limit the velocity contribution so a tiny accidental tug cannot switch modes.
export function landing(mini:boolean,dy:number,speed:number,travel:number){
  const dir=mini?-1:1
  const momentum=Math.max(-travel*.46,Math.min(travel*.46,speed*motion.projection))
  const commit=dir*dy>=motion.threshold && dir*(dy+momentum)>=travel*motion.commit
  return commit?mini:!mini
}

type Props={
  mini:boolean,showQueue?:(open:boolean)=>void,video?:boolean,width:number,height:number,barWidth:number,bottom:number,side:number,gap:number,
  title:string,artist:string,art:string,cover:(size:number)=>VirtualNode,revision:number,queue:boolean,
  fraction:number,playing:boolean,pending:boolean,accent:`#${string}`,
  expand:()=>void,collapse:()=>void,trigger:{current?:()=>void},children:VirtualNode
}

// Only this small view tracks the pan. The media controller and data pages
// keep their identities, and do not receive per-frame position updates.
export function PlayerMotion(p:Props){
  const {width:w,height:h,mini,bottom,barWidth}=p
  const travel=Math.max(1,h-bottom-motion.bar)
  const [phase,set]=useState<{value:number,snap:boolean}>()
  const drag=useRef<"idle"|"drawer"|"reject"|"tracking"|"snap">("idle")
  const timer=useRef<number>()
  const generation=useRef(0)
  const lastY=useRef<number>()
  const origin=useRef<{x:number,y:number}>()
  const latest=useRef(p)
  latest.current=p
  const base=mini?0:1
  function reset(){
    generation.current++
    lastY.current=undefined
    origin.current=undefined
    clearTimeout(timer.current)
    drag.current="idle"
    set(undefined)
  }
  function settle(open:boolean){
    if(drag.current==="snap")return
    clearTimeout(timer.current)
    const ticket=++generation.current
    drag.current="snap"
    set({value:open?1:0,snap:true})
    timer.current=setTimeout(()=>{
      if(ticket!==generation.current)return
      if(p.revision!==latest.current.revision||p.queue!==latest.current.queue||mini!==latest.current.mini){reset();return}
      if(open===latest.current.mini)(open?latest.current.expand:latest.current.collapse)()
      reset()
    },motion.snap*1000)
  }
  function tap(){
    if(drag.current==="reject")reset()
    if(drag.current!=="idle")return
    if(p.queue){p.collapse();return}
    drag.current="tracking"
    set({value:base,snap:false})
    const ticket=++generation.current
    timer.current=setTimeout(()=>{if(ticket===generation.current)settle(mini)},20)
  }
  p.trigger.current=tap
  useEffect(()=>{
    const scene=AppEvents?.scenePhase
    const cancel=(v:string)=>{if(v!=="active"&&drag.current!=="idle")reset()}
    scene?.addListener(cancel)
    return ()=>{scene?.removeListener(cancel);generation.current++;clearTimeout(timer.current);p.trigger.current=undefined}
  },[])
  useEffect(()=>{if(drag.current!=="idle")reset()},[mini,w,h,bottom,p.revision,p.queue,p.video])
  const dragBottom=mini||p.video||p.queue?motion.handle:52+p.gap+p.side
  const gesture=useMemo(()=>DragGesture({minDistance:motion.threshold,coordinateSpace:"local"})
    .onChanged(({startLocation,translation:t})=>{
      if(drag.current==="snap")return
      // A system-cancelled gesture can miss onEnded. Never inherit its axis.
      if(origin.current&&(origin.current.x!==startLocation.x||origin.current.y!==startLocation.y))reset()
      if(drag.current==="reject")return
      if(drag.current==="idle"){
        origin.current=startLocation
        if(!mini&&p.showQueue&&startLocation.x>=20&&startLocation.y<=dragBottom&&
          Math.abs(t.height)>1.5*Math.abs(t.width)&&
          (p.queue?t.height>0:!p.video&&startLocation.y>motion.handle&&t.height<0)){
          drag.current="drawer";return
        }
        if(p.queue||startLocation.y>dragBottom||startLocation.x<20||
          Math.abs(t.height)<1.25*Math.abs(t.width)||(mini?t.height>=0:t.height<=0)){
          drag.current="reject";return
        }
        drag.current="tracking"
      }
      if(drag.current==="drawer")return
      const y=clamp(base-t.height/travel)*travel
      if(lastY.current!==undefined&&Math.abs(lastY.current-y)<motion.minStep)return
      lastY.current=y
      set({value:y/travel,snap:false})
    })
    .onEnded(({translation,velocity,predictedEndTranslation})=>{
      if(drag.current==="drawer"){
        const sign=p.queue?1:-1
        const dy=sign*translation.height
        const projected=dy+Math.max(-60,Math.min(60,sign*(velocity?.height??0)*motion.projection))
        reset()
        if(dy>=20&&dy>1.5*Math.abs(translation.width)&&projected>=motion.drawer)latest.current.showQueue?.(!p.queue)
        return
      }
      if(drag.current==="tracking"){
        const speed=velocity?.height??((predictedEndTranslation?.height??translation.height)-translation.height)/.3
        settle(landing(mini,translation.height,speed,travel))
      }else if(drag.current==="reject")reset()
    }),[mini,travel,p.queue,p.revision,dragBottom,p.video])
  const t=phase?.value??base
  const width=mix(barWidth,w,t),height=mix(motion.bar,h,t)
  const side=mix(36,p.side,t)
  const radius=mix(27,12,t)
  const shift=mini?-travel:0
  const x=mix(13,(w-p.side)/2,t),y=mix(9,52+p.gap,t)
  const easing=useMemo(()=>phase?.snap?Animation.spring({duration:motion.snap,bounce:.025}):Animation.linear(0),[!!phase?.snap])
  const snap={animation:easing,value:t}
  const below=clamp((t-.12)/.10)
  const rail=Math.max(1,width-40)
  const controlsY=y+side+p.gap+60
  const controlsOpacity=clamp((height-controlsY-80)/48)
  const info=(stacked:boolean)=><VStack alignment="leading" spacing={3}
    frame={{width:Math.max(1,width-(stacked?40:x+side+22)),alignment:"leading"}}
    opacity={stacked?below:1-below}
    offset={{x:stacked?20:x+side+9,y:stacked?y+side+p.gap:Math.max(7,y+side/2-18)}}>
    <Text font={stacked?mix(15,21,t):14} fontWeight="bold" lineLimit={1} foregroundStyle="#161619">{p.title}</Text>
    <Text font={stacked?mix(12,16,t):12} lineLimit={1} foregroundStyle="#626269">{p.artist}</Text>
  </VStack>
  return <ZStack alignment="top" frame={{width:mini?barWidth:w,height:mini?motion.bar:h,alignment:"top"}}
    contentShape="rect" simultaneousGesture={gesture}>
    <ZStack opacity={phase&&!mini ? .01 : 1} allowsHitTesting={!phase} accessibilityHidden={!!phase}>{p.children}</ZStack>
    {phase&&<ZStack alignment="top" frame={{width:w,height:h}} offset={{x:0,y:shift}}
      allowsHitTesting={false} accessibilityHidden animation={snap}>
      <RoundedRectangle cornerRadius={0} fill="black" opacity={.22*t}/>
      <ZStack offset={{x:0,y:travel*(1-t)}}><ZStack alignment="topLeading" frame={{width,height,alignment:"topLeading"}} background={<ZStack frame={{width,height}} background="#FFFFFF" clipped>
        <RoundedRectangle cornerRadius={0} fill="#FFFFFF" frame={{width,height}}/>
        {!!p.art&&<Picture imageUrl={p.art} resizable scaleToFill frame={{width:w/3,height:h*1.55/3}} blur={40/3} scaleEffect={{x:3,y:3}} opacity={.21*t}/>}
      </ZStack>}
        clipShape={{type:"rect",cornerRadius:radius,style:"continuous"}}>
        {/* Keep the artwork at one resolution throughout the gesture. */}
        <ZStack offset={{x,y}}><ZStack scaleEffect={{x:side/p.side,y:side/p.side,anchor:"topLeading"}}>{p.cover(p.side)}</ZStack></ZStack>
        {info(false)}
        {info(true)}
        <VStack spacing={16} frame={{width:rail}} opacity={controlsOpacity}
          offset={{x:20,y:Math.max(controlsY,height-116)}}>
          <ZStack alignment="leading">
            <RoundedRectangle cornerRadius={2} fill="#DDDDE2" frame={{width:rail,height:4}}/>
            <RoundedRectangle cornerRadius={2} fill={p.accent} frame={{width:rail*clamp(p.fraction),height:4}}/>
          </ZStack>
          <HStack spacing={Math.min(44,rail/7)} foregroundStyle="#232327">
            <Image systemName="backward.end.fill" font={21}/>
            <ZStack frame={{width:58,height:58}} background={p.accent} clipShape="capsule">
              {p.pending?<ProgressView tint="white"/>:<Image systemName={p.playing?"pause.fill":"play.fill"} foregroundStyle="white" font={24}/>}
            </ZStack>
            <Image systemName="forward.end.fill" font={21}/>
          </HStack>
        </VStack>
      </ZStack></ZStack>
    </ZStack>}
  </ZStack>
}
