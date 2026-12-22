import {AppEvents,DragGesture,Image,RoundedRectangle,Text,VStack,ZStack,useMemo,useRef,useState,useEffect,type VirtualNode} from "scripting"

const motion={threshold:10,projection:.17,commit:.37,snap:.26,handle:56,bar:54}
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
  mini:boolean,width:number,height:number,barWidth:number,bottom:number,side:number,gap:number,
  title:string,artist:string,art:string,cover:(size:number)=>VirtualNode,revision:number,queue:boolean,
  expand:()=>void,collapse:()=>void,trigger:{current?:()=>void},children:VirtualNode
}

// Only this small view tracks the pan. The media controller and data pages
// keep their identities, and do not receive per-frame position updates.
export function PlayerMotion(p:Props){
  const {width:w,height:h,mini,bottom,barWidth}=p
  const travel=Math.max(1,h-bottom-motion.bar)
  const [phase,set]=useState<{value:number,snap:boolean}>()
  const drag=useRef<"idle"|"reject"|"tracking"|"snap">("idle")
  const timer=useRef<number>()
  const latest=useRef(p)
  latest.current=p
  const base=mini?0:1
  function reset(){
    clearTimeout(timer.current)
    drag.current="idle"
    set(undefined)
  }
  function settle(open:boolean){
    if(drag.current==="snap")return
    drag.current="snap"
    set({value:open?1:0,snap:true})
    timer.current=setTimeout(()=>{
      if(open===latest.current.mini)(open?latest.current.expand:latest.current.collapse)()
      reset()
    },motion.snap*1000)
  }
  function tap(){
    if(drag.current!=="idle")return
    if(p.queue){p.collapse();return}
    drag.current="tracking"
    set({value:base,snap:false})
    timer.current=setTimeout(()=>settle(mini),20)
  }
  p.trigger.current=tap
  useEffect(()=>{
    const scene=AppEvents?.scenePhase
    const cancel=(v:string)=>{if(v!=="active"&&drag.current!=="idle")reset()}
    scene?.addListener(cancel)
    return ()=>{scene?.removeListener(cancel);clearTimeout(timer.current);p.trigger.current=undefined}
  },[])
  useEffect(()=>{if(drag.current!=="idle")reset()},[mini,w,h,bottom,p.revision,p.queue])
  const gesture=useMemo(()=>DragGesture({minDistance:motion.threshold,coordinateSpace:"local"})
    .onChanged(({startLocation,translation:t})=>{
      if(drag.current==="snap"||drag.current==="reject")return
      if(drag.current==="idle"){
        if(p.queue||startLocation.y>motion.handle||startLocation.x<20||
          Math.abs(t.height)<1.25*Math.abs(t.width)||(mini?t.height>=0:t.height<=0)){
          drag.current="reject";return
        }
        drag.current="tracking"
      }
      set({value:clamp(base-t.height/travel),snap:false})
    })
    .onEnded(({translation,velocity,predictedEndTranslation})=>{
      if(drag.current==="tracking"){
        const speed=velocity?.height??((predictedEndTranslation?.height??translation.height)-translation.height)/.3
        settle(landing(mini,translation.height,speed,travel))
      }else if(drag.current==="reject")drag.current="idle"
    }),[mini,travel,p.queue])
  const t=phase?.value??base
  const width=mix(barWidth,w,t),height=mix(motion.bar,h,t)
  const side=mix(36,p.side,t)
  const radius=mix(27,12,t)
  const shift=mini?-travel:0
  const x=mix(13,(w-p.side)/2,t),y=mix(9,52+p.gap,t)
  const snap={animation:phase?.snap?Animation.spring({duration:motion.snap,bounce:.025}):Animation.linear(0),value:t}
  const below=clamp((t-.12)/.10)
  const info=(stacked:boolean)=><VStack alignment="leading" spacing={3}
    frame={{width:Math.max(1,width-(stacked?40:x+side+22)),alignment:"leading"}}
    opacity={stacked?below:1-below}
    offset={{x:stacked?20:x+side+9,y:stacked?y+side+p.gap:Math.max(7,y+side/2-18)}}>
    <Text font={stacked?mix(15,21,t):14} fontWeight="bold" lineLimit={1} foregroundStyle="#161619">{p.title}</Text>
    <Text font={stacked?mix(12,16,t):12} lineLimit={1} foregroundStyle="#626269">{p.artist}</Text>
  </VStack>
  return <ZStack alignment="top" frame={{width:mini?barWidth:w,height:mini?motion.bar:h,alignment:"top"}}
    contentShape="rect" simultaneousGesture={gesture}>
    <ZStack opacity={phase ? .01 : 1}>{p.children}</ZStack>
    {phase&&<ZStack alignment="top" frame={{width:w,height:h}} offset={{x:0,y:shift}}
      allowsHitTesting={false} accessibilityHidden animation={snap}>
      <RoundedRectangle cornerRadius={0} fill="black" opacity={.22*t}/>
      <ZStack offset={{x:0,y:travel*(1-t)}}><ZStack alignment="topLeading" frame={{width,height,alignment:"topLeading"}} background={<ZStack frame={{width,height}} background="#FFFFFF" clipped>
        {!!p.art&&<Image imageUrl={p.art} resizable scaleToFill frame={{width:w,height:h}} blur={40} opacity={.21*t}/>}
      </ZStack>}
        clipShape={{type:"rect",cornerRadius:radius,style:"continuous"}}>
        <ZStack offset={{x,y}}>{p.cover(side)}</ZStack>
        {info(false)}
        {info(true)}
      </ZStack></ZStack>
    </ZStack>}
  </ZStack>
}
