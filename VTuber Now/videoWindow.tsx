import {Button,HStack,Image,AppEvents,DragGesture,VStack,ZStack,Text,useMemo,useRef,useState,useEffect,type VirtualNode} from "scripting"

const motion={step:.75,start:9,projection:.16,snap:.29,threshold:.28,minimum:56,maximum:132}
export function destination(compact:boolean,dy:number,speed:number,travel:number){
  const projected=dy+Math.max(-travel*.45,Math.min(travel*.45,speed*motion.projection))
  if(compact&&dy>36&&projected>108)return "dismiss"
  const direction=compact?-1:1
  const commit=Math.min(motion.maximum,Math.max(motion.minimum,travel*motion.threshold))
  return direction*dy>=motion.start&&direction*projected>=commit?!compact:compact
}
type WindowProps={
  width:number,height:number,compactHeight:number,compact:boolean,title:string,request?:number,
  resize:(compact:boolean)=>void,close:()=>void,header:VirtualNode,body:VirtualNode
}
// Only this parent moves. Keep the WebView, chat and scroll view at their layout sizes.
export function VideoWindow(p:WindowProps){
  const travel=Math.max(0,p.height-p.compactHeight)
  const base=p.compact?travel:0
  const [shift,move]=useState<number>()
  const drag=useRef<{x:number,y:number,reject:boolean,last:number}>()
  const latest=useRef(p)
  latest.current=p
  function reset(){drag.current=undefined;move(undefined)}
  useEffect(()=>{
    if(!travel&&p.compact)p.resize(false)
    if(drag.current)reset()
    const scene=AppEvents?.scenePhase
    const cancel=(phase:string)=>{if(phase!=="active"&&drag.current)reset()}
    scene?.addListener(cancel)
    return ()=>scene?.removeListener(cancel)
  },[p.request,p.compact,travel])
  const gesture=useMemo(()=>DragGesture({minDistance:motion.start,coordinateSpace:"global"})
    .onChanged(({startLocation:s,translation:t})=>{
      let state=drag.current
      if(!state||state.x!==s.x||state.y!==s.y){
        state=drag.current={x:s.x,y:s.y,reject:Math.abs(t.height)<1.35*Math.abs(t.width),last:base}
        if(state.reject){move(undefined);return}
      }
      if(state.reject)return
      const y=base+t.height
      const offset=Math.max(0,Math.min(travel,y))+(p.compact?Math.min(64,Math.max(0,y-travel)*.36):0)
      if(Math.abs(state.last-offset)<motion.step)return
      state.last=offset
      move(offset)
    })
    .onEnded(({translation:t,velocity,predictedEndTranslation})=>{
      const state=drag.current
      if(!state||state.reject||Math.abs(t.height)<1.15*Math.abs(t.width)){reset();return}
      const speed=velocity?.height??((predictedEndTranslation?.height??t.height)-t.height)/.3
      const target=destination(p.compact,t.height,speed,travel)
      if(target==="dismiss"){latest.current.close();return}
      latest.current.resize(target)
      reset()
    }),[travel,p.compact,p.request])
  const y=shift??base
  const fraction=travel?Math.min(1,y/travel):0
  const scale=1-fraction*Math.min(.04,16/p.width)
  const visibility=Math.min(1,Math.max(0,(travel-y)/Math.min(150,travel||1)))
  const detail=travel===0&&!p.compact?1:visibility
  const transition={animation:shift===undefined?Animation.spring({duration:motion.snap,bounce:.025}):Animation.linear(0),value:y}
  return <VStack spacing={0} frame={{width:p.width,height:p.height,alignment:"top"}}
    background="systemBackground" foregroundStyle="label"
    clipShape={{type:"rect",cornerRadius:26*fraction,style:"continuous"}}
    shadow={{color:"rgba(20,35,55,0.18)",radius:10*fraction,y:-2*fraction}}
    scaleEffect={{x:scale,y:scale,anchor:"top"}} offset={{x:0,y}} animation={transition}>
    <VStack spacing={0} contentShape="rect" simultaneousGesture={Device.isMac?undefined:gesture}>{p.header}</VStack>
    <ZStack alignment="top" frame={{maxWidth:"infinity",maxHeight:"infinity",alignment:"top"}} clipped>
      <Button buttonStyle="plain" accessibilityLabel={"展开视频 · "+p.title} action={()=>p.resize(false)}
        opacity={1-detail} accessibilityHidden={!p.compact} allowsHitTesting={p.compact&&shift===undefined}
        simultaneousGesture={Device.isMac?undefined:gesture}>
        <HStack spacing={8} padding={{horizontal:14}} frame={{height:44}} contentShape="rect">
          <Text font={14} fontWeight="semibold" lineLimit={1} frame={{maxWidth:"infinity",alignment:"leading"}}>{p.title}</Text>
          <Image systemName="chevron.up" font={12} fontWeight="semibold" foregroundStyle="secondaryLabel"/>
        </HStack>
      </Button>
      <VStack spacing={0} frame={{maxWidth:"infinity",maxHeight:"infinity"}} clipped
        opacity={detail} accessibilityHidden={p.compact} allowsHitTesting={!p.compact&&shift===undefined}>
        {p.body}
      </VStack>
    </ZStack>
  </VStack>
}
