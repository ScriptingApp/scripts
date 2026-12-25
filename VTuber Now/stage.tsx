import {Picture} from "./picture"
import {AppEvents,Button,HStack,Image,ProgressView,Spacer,Text,VideoPlayer,WebView,VStack,ZStack,useEffect,useState} from "scripting"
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
  const [failed,fail]=useState("")
  const [attempt,retry]=useState(0)
  const source=directVideo(media.source)
  if(!failed&&source)return <NativeVideo media={media} source={source} fail={()=>fail("视频源无法播放")}/>
  if(!failed&&videoOK(media.id))return <YouTubeVideo key={attempt} media={media} reload={()=>retry(i=>i+1)} attempt={attempt} fail={fail}/>
  return <ZStack frame={{height:media.height,maxWidth:"infinity"}} background="#151D29" clipped>
    {videoOK(media.id)&&<Picture imageUrl={"https://i.ytimg.com/vi/"+media.id+"/hqdefault.jpg"} resizable scaleToFill
      frame={{height:media.height,maxWidth:"infinity"}} clipped opacity={.48}/>}
    <VStack spacing={10}>
      <Text font={14} fontWeight="semibold" foregroundStyle="white">{failed||"暂无可播放的视频"}</Text>
      <HStack spacing={10}>
        {!!failed&&<Button title="重试" buttonStyle="bordered" action={()=>{retry(n=>n+1);fail("")}}/>}
        <Button buttonStyle="plain" action={media.change}>
          <HStack spacing={6} padding={{horizontal:16}} frame={{height:44}} foregroundStyle="#132337" background="white" clipShape="capsule">
            <Image systemName="link" font={15}/><Text font={14} fontWeight="bold">{source?"更换直链":"添加直链"}</Text>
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

const errors:Record<number,string>={
  2:"视频参数无效",5:"此设备无法播放该格式",100:"视频已删除或设为私密",
  101:"发布者限制嵌入播放",150:"发布者限制嵌入播放",153:"未能验证播放器来源"
}

export function frameHTML(id:string,start:number,end:number|undefined,live:boolean,origin:string,alternate:boolean){
  const target=mediaTarget(id,start,end)
  if(!target)throw Error("无效视频编号")
  const host=alternate?"https://www.youtube-nocookie.com":"https://www.youtube.com"
  const timing=live?"":"&start="+target.start+(target.end?"&end="+target.end:"")
  const src=host+"/embed/"+id+"?enablejsapi=1&playsinline=1&fs=1&controls=1&origin="+encodeURIComponent(origin)+timing
  return `<!doctype html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="referrer" content="strict-origin-when-cross-origin">
<style>
html,body,iframe{width:100%;height:100%;margin:0;padding:0;border:0;display:block;overflow:hidden;background:#000}
iframe{position:fixed;inset:0}
</style></head><body>
<iframe id="video" title="YouTube" frameborder="0" allowfullscreen allow="autoplay; encrypted-media; picture-in-picture; fullscreen" src="${src}"></iframe>
<script>
const stopAt=${live?0:target.end||0}
let player, timer, finished=false, last=-1
function send(code,seconds){window.webkit.messageHandlers.playback.postMessage({code,seconds:seconds||0})}
function finish(){
  if(finished)return
  finished=true
  clearInterval(timer)
  send(-2)
}
function sample(){
  const t=player.getCurrentTime()
  if(stopAt && t>=stopAt){finish();player.pauseVideo();return}
  if(Math.abs(t-last)>=1){last=t;send(-5,t)}
}
function onYouTubeIframeAPIReady(){
  player=new YT.Player("video",{events:{
    onReady(e){send(0);e.target.playVideo()},
    onAutoplayBlocked(){send(-3)},
    onError(e){clearInterval(timer);send(e.data)},
    onStateChange(e){
      clearInterval(timer)
      if(e.data===1){finished=false;send(-1);timer=setInterval(sample,stopAt?250:1000)}
      if(e.data===3)send(-7)
      if(e.data===2&&!finished){sample();if(!finished)send(-6)}
      if(e.data===0)finish()
    }
  }})
}
</script><script src="https://www.youtube.com/iframe_api" onerror="send(-4)"></script></body></html>`
}

// The frame owns its controls. Resizing the sheet only changes its viewport.
function YouTubeVideo({media,attempt,fail,reload}:{media:Media,attempt:number,reload:()=>void,fail:(message:string)=>void}){
  const [web]=useState(()=>new WebViewController({
    allowsInlineMediaPlayback:true,allowsPictureInPictureMediaPlayback:true,
    mediaTypesRequiringUserActionForPlayback:"none",
    settings:Device.isMac?undefined:{isScrollEnabled:false,bounces:false,showsHorizontalScrollIndicator:false,showsVerticalScrollIndicator:false}
  }))
  const [hint,show]=useState("正在连接…")
  useEffect(()=>{
    let active=true,ready=false,started=false,foreground=true
    let phase="connect",last=-1,blocked=false,stalled=false
    let timeout:number|undefined
    // A ready iframe can still be blocked. Keep its controls usable.
    function arm(){
      clearTimeout(timeout)
      if(!active||!foreground||!phase)return
      timeout=setTimeout(()=>{
        if(!active||!foreground)return
        if(phase==="connect")error(-4)
        else {stalled=true;show(phase==="start"?"请点画面播放":"播放停滞，请重试")}
      },phase==="connect"?18000:phase==="start"?5000:14000)
    }
    function scene(state:string){
      foreground=state==="active"
      arm()
    }
    const scenes=Device.isMac?undefined:AppEvents?.scenePhase
    scenes?.addListener(scene)
    function error(code:number){
      if(!active)return
      active=false
      clearTimeout(timeout)
      fail(errors[code]||"暂时无法连接 YouTube")
    }
    arm()
    const terminated=()=>error(-4)
    void web.addEventListener?.("webContentProcessTerminated",terminated).catch(()=>{})
    web.shouldAllowRequest=async r=>r.navigationType!=="linkActivated"&&/^(https:|about:|data:)/.test(r.url)
    async function load(){
      await web.addScriptMessageHandler<{code:number,seconds:number}>("playback",({code,seconds})=>{
        if(!active)return
        if(code===0||code===-1)ready=true
        if(code===0&&!started){phase="start";show("正在加载…");arm()}
        if(code===-3){blocked=true;phase="";arm();show("请点画面播放")}
        if(code===-7&&!blocked&&phase!=="buffer"){
          if(phase!=="progress"){phase="buffer";arm()}
          if(!stalled)show("正在缓冲…")
        }
        if(code===-1){
          blocked=false
          if(phase!=="progress"){phase="progress";stalled=false;arm()}
          if(!stalled)show("")
          if(!started){started=true;media.onStart()}
        }
        if(code===-2||code===-6){
          phase="";stalled=false;arm();show("")
          if(code===-2)media.onEnd()
        }
        if(code===-5&&started&&Number.isFinite(seconds)&&seconds>=0&&seconds!==last){
          last=seconds
          if(phase==="progress"){stalled=false;arm();show("")}
          if(!media.live)media.onPosition(seconds)
        }
        if(code>0||code===-4)error(code)
      })
      if(!active)return
      const origin=Device.isMac?"https://com.scripting.mac":"https://com.scripting.ios"
      const html=frameHTML(media.id,media.start??0,media.end,media.live,origin,attempt%2===1)
      if(!await web.loadHTML(html,origin+"/")&&!ready)error(-4)
    }
    void load().catch(()=>{if(!ready)error(-4)})
    return ()=>{
      active=false
      scenes?.removeListener(scene)
      clearTimeout(timeout)
      web.dispose()
    }
  },[])
  return <VStack spacing={0}>
    <WebView controller={web} frame={{height:media.height,maxWidth:"infinity"}} background="black" clipped/>
    {!!hint&&<HStack padding={{horizontal:14}} frame={{height:44}}>
      <Text font={13} foregroundStyle="secondaryLabel">{hint}</Text><Spacer/>
      <Button title="重新加载" action={reload}/>
    </HStack>}
  </VStack>
}
