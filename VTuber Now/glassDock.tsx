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
  const ease=useMemo(()=>dock?Animation.spring({duration:.27,bounce:.045}):Animation.easeOut(.15),[dock])
  return {gesture,offset,preview:Math.round(offset/cell),dragging:x!==undefined,
    snap:{animation:ease,value:index+":"+revision.current}}
}

const native=parseInt(Device.systemVersion,10)>=26 && typeof UIGlass!=="undefined"
const surface=native?{glass:UIGlass.regular(),shape:"capsule" as const}:false
const lens=native?{glass:UIGlass.clear(),shape:"capsule" as const}:false
const optics={inset:4,maxWidth:94,stretch:15,zoom:1.13}

export function lensFrame(width:number,count:number,compact:boolean,position:number,moving:boolean){
  const height=compact?48:57
  const cell=(width-2*optics.inset)/count
  const at=Math.min(count-1,Math.max(0,position))
  const center=(at-(count-1)/2)*cell
  const stretch=moving?Math.sin(Math.PI*(at%1)):0
  const w=Math.min(width-2*optics.inset-2*Math.abs(center),
    Math.min(optics.maxWidth,cell-3)+(moving?3:0)+stretch*optics.stretch)
  const h=height-(moving?6:10)-stretch*2
  return {height,cell,center,w,h}
}

// Glass and touch targets have separate coordinate spaces. Only the visible
// part inside the lens magnifies, with a separate focal point for each icon to keep text legible.
export function GlassDock({items,width,tab,select,compact=false,accent}:{
  items:string[][],width:number,tab:number,select:(index:number)=>void,compact?:boolean,accent:`#${string}`
}){
  const dark=useColorScheme()==="dark"
  const count=items.length
  const drag=usePillDrag(tab,count,(width-2*optics.inset)/count,select,true)
  const moving=drag.dragging
  const {height,cell,center,w,h}=lensFrame(width,count,compact,drag.offset*count/(width-2*optics.inset),moving)
  const ink={light:accent,dark:"#74C5FF" as const}
  const light=.5+center/width
  const edge=dark?"rgba(0,0,0,0.65)":"rgba(47,65,89,0.27)"
  const glint=dark?"rgba(255,255,255,0.41)":"#FFFFFF"
  const clear="rgba(255,255,255,0)"
  const rim=<RoundedRectangle cornerRadius={h/2} fill="black" frame={{width:w,height:h}} offset={{x:center,y:0}}/>
  const labels=(inside:boolean)=><HStack spacing={0} frame={{width,height}}>
    {items.map(([label,icon],i)=><VStack key={label} spacing={2} frame={{width:cell,height:height-4}}
      scaleEffect={inside?optics.zoom:1} foregroundStyle={inside||(!moving&&i===tab)?ink:"label"}>
      <Image systemName={icon} font={19}/>
      {!compact&&<Text font={11} fontWeight="semibold" lineLimit={1}>{label}</Text>}
    </VStack>)}
  </HStack>
  return <ZStack frame={{width,height}}>
    <ZStack frame={{width,height}} allowsHitTesting={false} accessibilityHidden>
      <RoundedRectangle cornerRadius={height/2} frame={{width,height}}
        fill={{colors:dark?["rgba(64,70,83,0.22)","rgba(18,22,30,0.12)"]:["rgba(255,255,255,0.16)","rgba(175,188,207,0.09)"],startPoint:"top",endPoint:"bottom"}}
        background={native?"clear":"regularMaterial"} clipShape="capsule" glassEffect={surface}
        shadow={{color:dark?"rgba(0,0,0,0.36)":"rgba(37,55,77,0.16)",radius:7,y:3}}/>
      <RoundedRectangle cornerRadius={height/2} frame={{width:width-1,height:height-1}} fill="clear"
        stroke={{colors:[glint,clear,edge],startPoint:"top",endPoint:"bottom"}}/>
      <RoundedRectangle cornerRadius={(height-4)/2} frame={{width:width-4,height:height-4}} fill="clear"
        stroke={{colors:[glint,clear,clear,glint],startPoint:"topLeading",endPoint:"bottomTrailing"}} opacity={dark?.33:.68}/>
      <ZStack frame={{width:w,height:h}} offset={{x:center,y:0}} animation={drag.snap}>
        <RoundedRectangle cornerRadius={h/2} frame={{width:w,height:h}}
          fill={{colors:dark?["rgba(255,255,255,0.17)","rgba(255,255,255,0.055)","rgba(255,255,255,0.13)"]:
            ["rgba(255,255,255,0.36)","rgba(67,86,114,0.05)","rgba(76,98,128,0.12)"],startPoint:"top",endPoint:"bottom"}}
          glassEffect={lens}
          shadow={{color:edge,radius:moving?4:2,y:moving?2:1}}/>
        <RoundedRectangle cornerRadius={h/2} frame={{width:w,height:h}} fill={accent} opacity={moving?.075:.046}/>
        <RoundedRectangle cornerRadius={h/2} frame={{width:w-1,height:h-1}} fill="clear"
          stroke={{colors:[glint,clear,edge,glint],startPoint:{x:light,y:0},endPoint:{x:1-light,y:1}}}/>
        <RoundedRectangle cornerRadius={(h-4)/2} frame={{width:w-4,height:h-4}} fill="clear"
          stroke={{colors:[glint,clear,clear,accent],startPoint:{x:1-light,y:0},endPoint:{x:light,y:1}}} opacity={moving?.58:.27}/>
      </ZStack>
      <ZStack mask={moving?<ZStack frame={{width,height}} compositingGroup>
        <RoundedRectangle cornerRadius={0} frame={{width,height}} fill="black"/>
        <ZStack blendMode="destinationOut">{rim}</ZStack>
      </ZStack>:undefined}>{labels(false)}</ZStack>
      {moving&&<ZStack frame={{width,height}} mask={rim}>
        {labels(true)}
      </ZStack>}
    </ZStack>
    <HStack spacing={0}>
      {items.map(([label],i)=><Button key={label} buttonStyle="plain" accessibilityLabel={label}
        highPriorityGesture={tab===i?drag.gesture:undefined} action={()=>select(i)}>
        <RoundedRectangle cornerRadius={0} fill="clear" frame={{width:cell,height:height-4}} contentShape="rect"/>
      </Button>)}
    </HStack>
  </ZStack>
}
