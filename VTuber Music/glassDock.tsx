import {AppEvents,Button,DragGesture,HStack,Image,RoundedRectangle,Text,VStack,ZStack,useColorScheme,useEffect,useMemo,useRef,useState} from "scripting"

// Drag the stationary selected button, never the moving shape. Only release changes pages.
export function usePillDrag(index:number,count:number,cell:number,select:(i:number)=>void,dock=false){
  const [x,move]=useState<number|undefined>()
  const commit=useRef(select)
  commit.current=select
  const revision=useRef(0)
  const active=useRef(false)
  const last=useRef<number>()
  const signature=index+"-"+count+"-"+cell
  const current=useRef(signature)
  current.current=signature
  function settle(){
    last.current=undefined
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
    return DragGesture({minDistance:dock?1:3,coordinateSpace:"global"})
      .onChanged(({translation})=>{
        if(current.current!==signature)return
        if(!active.current&&Math.abs(translation.width)<Math.abs(translation.height))return
        active.current=true
        const next=position(translation.width)
        if(last.current!==undefined&&Math.abs(last.current-next)<.5)return
        last.current=next
        move(next)
      })
      .onEnded(({translation})=>{
        if(!active.current||current.current!==signature)return
        const target=Math.round(position(translation.width)/cell)
        settle()
        if(target!==index&&Math.abs(translation.height)<72)commit.current(target)
      })
  },[signature,dock])
  // The animation key stays fixed during tracking, including direction changes.
  const offset=x??index*cell
  const ease=useMemo(()=>dock?Animation.spring({duration:.28,bounce:.12}):Animation.easeOut(.15),[dock])
  return {gesture,offset,preview:Math.round(offset/cell),dragging:x!==undefined,
    snap:{animation:ease,value:index+":"+revision.current}}
}

const native=parseInt(Device.systemVersion,10)>=26 && typeof UIGlass!=="undefined"
const surface=native?UIGlass.regular():false
const lens=native?UIGlass.clear().interactive():false

// Keep the two glass surfaces as siblings. Buttons never move or resize.
export function GlassDock({items,width,tab,select,compact=false,accent}:{
  items:string[][],width:number,tab:number,select:(index:number)=>void,compact?:boolean,accent:`#${string}`
}){
  const dark=useColorScheme()==="dark"
  const cell=(width-8)/items.length,height=compact?48:57
  const drag=usePillDrag(tab,items.length,cell,select,true)
  const at=drag.offset/cell
  const lifted=drag.dragging
  const travel=lifted?Math.sin(Math.PI*(at-Math.floor(at))):0
  const w=Math.min(88,cell-4)+travel*Math.min(23,cell*.16)
  const h=height-(lifted?5:10)-travel*2
  const shine=.18+.64*at/(items.length-1)
  const glassTint=dark?"rgba(255,255,255,0.13)":"rgba(85,97,116,0.10)"
  return <ZStack alignment="leading" frame={{width,height}} clipShape="capsule">
    <RoundedRectangle cornerRadius={height/2} frame={{width,height}}
      fill={{colors:dark?["rgba(57,66,86,0.25)","rgba(26,29,40,0.16)"]:["rgba(255,255,255,0.4)","rgba(255,255,255,0.18)"],startPoint:"top",endPoint:"bottom"}}
      background={native?"clear":"regularMaterial"} clipShape="capsule" glassEffect={surface}
      allowsHitTesting={false} accessibilityHidden/>
    <RoundedRectangle cornerRadius={height/2} frame={{width:width-1,height:height-1}}
      fill="clear" stroke={{colors:["rgba(255,255,255,0.82)","rgba(255,255,255,0.25)","rgba(124,136,147,0.17)"],startPoint:"topLeading",endPoint:"bottomTrailing"}}
      opacity={dark?.38:.88} allowsHitTesting={false} accessibilityHidden/>
    <ZStack frame={{width:w,height:h}} offset={{x:4+drag.offset+(cell-w)/2,y:0}}
      animation={drag.snap} allowsHitTesting={false} accessibilityHidden>
      <RoundedRectangle cornerRadius={h/2} frame={{width:w,height:h}} fill={glassTint}
        glassEffect={lens} clipShape="capsule"/>
      <RoundedRectangle cornerRadius={h/2} frame={{width:w,height:h}} fill={accent} opacity={lifted?.10:.035}/>
      <RoundedRectangle cornerRadius={h/2} frame={{width:w-1,height:h-1}}
        fill="clear" stroke={{colors:["#FFFFFF","rgba(255,255,255,0.04)",accent,"#FFFFFF"],startPoint:{x:shine,y:0},endPoint:{x:1-shine,y:1}}}
        opacity={lifted?.75:.24}/>
    </ZStack>
    <HStack spacing={0} padding={{horizontal:4}}>
      {items.map(([label,icon],i)=>{
        const focus=lifted?Math.max(0,1-Math.abs(at-i)):0
        const scale=1+focus*.12
        const pull=(at-i)*focus*16
        return <Button key={label} buttonStyle="plain" accessibilityLabel={label}
          highPriorityGesture={tab===i?drag.gesture:undefined} action={()=>select(i)}>
          <VStack spacing={2} frame={{width:cell,height:height-4}} contentShape="rect"
            foregroundStyle={i===drag.preview?accent:"label"} animation={drag.snap}>
            <Image systemName={icon} font={19} scaleEffect={{x:scale,y:scale}} offset={{x:pull,y:-focus*1.5}}/>
            {!compact&&<Text font={11} fontWeight="semibold" lineLimit={1}>{label}</Text>}
          </VStack>
        </Button>
      })}
    </HStack>
  </ZStack>
}
