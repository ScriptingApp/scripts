import {Button,HStack,Image,ProgressView,Text,VideoPlayer,VStack,ZStack,useEffect,useState} from "scripting"
import {videoOK} from "./videoModel"

// A watch page is only for the explicit external action, never an AVPlayer source.
export function mediaTarget(id:string,offset?:number,stop?:number){
  if(!videoOK(id))return
  const start=Number.isFinite(offset)?Math.max(0,Math.floor(offset!)):0
  const end=Number.isFinite(stop)&&Math.floor(stop!)>start?Math.floor(stop!):undefined
  return {start,end,url:"https://www.youtube.com/watch?v="+id+(start?"&t="+start+"s":"")}
}
export function directVideo(raw?:string){
  const url=raw?.trim()
  if(!url||/[\s\\\x00-\x1f]/.test(url))return
  const match=/^https:\/\/([\w.-]+)(?::\d{1,5})?\/[^?#]+\.(?:m3u8|mp4|m4v|mov)(?:\?[^#]*)?(?:#.*)?$/i.exec(url)
  if(!match||/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)\.?$/i.test(match[1]))return
  return url
}

type Media={
  id:string,height:number,source?:string,live:boolean,start?:number,end?:number,
  change:()=>void,onStart:()=>void,onEnd:()=>void,onPosition:(s:number)=>void
}
export function MediaStage(media:Media){
  const [failed,fail]=useState(false)
  const source=directVideo(media.source)
  if(source&&!failed)return <NativeVideo media={media} source={source} fail={()=>fail(true)}/>
  return <ZStack frame={{height:media.height,maxWidth:"infinity"}} background="#151D29" clipped>
    {videoOK(media.id)&&<Image imageUrl={"https://i.ytimg.com/vi/"+media.id+"/hqdefault.jpg"} resizable scaleToFill
      frame={{height:media.height,maxWidth:"infinity"}} clipped opacity={.48}/>}
    <VStack spacing={10}>
      <Text font={14} fontWeight="semibold" foregroundStyle="white">{failed?"视频源无法播放":"暂无视频直链"}</Text>
      <HStack spacing={10}>
        {failed&&<Button title="重试" buttonStyle="bordered" action={()=>fail(false)}/>}
        <Button buttonStyle="plain" action={media.change}>
          <HStack spacing={6} padding={{horizontal:16}} frame={{height:44}} foregroundStyle="#132337" background="white" clipShape="capsule">
            <Image systemName="link" font={15}/><Text font={14} fontWeight="bold">{failed?"更换直链":"添加直链"}</Text>
          </HStack>
        </Button>
      </HStack>
    </VStack>
  </ZStack>
}

function NativeVideo({media,source,fail}:{media:Media,source:string,fail:()=>void}){
  const [player]=useState(()=>new AVPlayer())
  const [ready,setReady]=useState(false)
  useEffect(()=>{
    let active=true,started=false,ended=false,prepared=false
    let poll:number|undefined
    const timeout=setTimeout(error,18000)
    function error(){
      if(!active)return
      active=false
      clearTimeout(timeout)
      clearInterval(poll)
      player.pause()
      fail()
    }
    function finish(){
      if(!active||ended)return
      ended=true
      media.onEnd()
    }
    player.onError=error
    player.onEnded=finish
    player.onTimeControlStatusChanged=status=>{
      if(!active||status!==TimeControlStatus.playing)return
      ended=false
      if(!started){started=true;media.onStart()}
    }
    player.onReadyToPlay=()=>{
      if(!active||prepared)return
      prepared=true
      clearTimeout(timeout)
      setReady(true)
      const start=media.live?0:media.start??0
      if(start>0&&(!player.duration||start<player.duration))player.currentTime=start
      if(!media.live)poll=setInterval(()=>{
        if(!active||ended)return
        const seconds=player.currentTime
        if(!Number.isFinite(seconds)||seconds<0)return
        if(media.end!==undefined&&media.end>start&&seconds>=media.end){
          player.pause()
          player.currentTime=start
          finish()
        }else media.onPosition(seconds)
      },media.end===undefined?1000:250)
      player.play()
    }
    try{if(!player.setSource(source))error()}catch{error()}
    return ()=>{
      active=false
      clearTimeout(timeout)
      clearInterval(poll)
      player.onReadyToPlay=player.onEnded=player.onError=player.onTimeControlStatusChanged=null
      player.dispose()
    }
  },[])
  return <ZStack frame={{maxWidth:"infinity",height:media.height}} background="black">
    <VideoPlayer player={player} frame={{maxWidth:"infinity",height:media.height}}/>
    {!ready&&<ProgressView tint="white" allowsHitTesting={false}/>}
  </ZStack>
}
