import {Button,GeometryReader,ZStack,useRef,useState,useEffect,type VirtualNode} from "scripting"

export type Box={x:number,y:number,width:number,height:number}
type Layer="song"|"release"|"list"
type Origin={layer:Layer,box:Box}
export type ZoomStart=(layer:Layer,box?:Box)=>void

// Global geometry is sampled by the native view. Scrolling never updates app state.
export function ZoomButton({source,start,layer,label,tap,children}:{source?:{current?:Box},start:ZoomStart,layer:Layer,label:string,tap:()=>void,children:VirtualNode}){
  const local=useRef<Box>()
  const frame=source||local
  return <Button buttonStyle="plain" accessibilityLabel={label} action={()=>{start(layer,frame.current);tap()}}>
    <ZStack contentShape="rect" background={<GeometryReader coordinateSpaces={["global"]}>{proxy=>{
      if(typeof proxy.frame==="function")frame.current=proxy.frame("global")
      return <ZStack allowsHitTesting={false}/>
    }}</GeometryReader>}>{children}</ZStack>
  </Button>
}

export function useCoverZoom(width:number,height:number,top:number){
  const [origin,setOrigin]=useState<Origin>()
  useEffect(()=>{
    if(!origin)return
    // Commit the starting rectangle before animating with one native transaction.
    const timer=setTimeout(()=>setOrigin(undefined),24)
    return ()=>clearTimeout(timer)
  },[origin])
  const start:ZoomStart=(layer,box)=>{
    if(!width||!height)return
    const fallback={x:width*.15,y:top+height*.25,width:width*.7,height:height*.5}
    setOrigin({layer,box:box&&box.width>0&&box.height>0?box:fallback})
  }
  function style(layer:Layer){
    const box=origin?.layer===layer?origin.box:undefined
    const scale=box?Math.min(.86,Math.max(.12,box.width/width)):1
    return {
      scaleEffect:scale,
      offset:box?{x:box.x+(box.width-width)/2,y:box.y-top+(box.height-height)/2}:{x:0,y:0},
      animation:{animation:Animation.snappy({duration:box?0:.30,extraBounce:0}),value:!box}
    }
  }
  return {start,style}
}
