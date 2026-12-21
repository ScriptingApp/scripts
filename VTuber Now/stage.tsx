import {Button,HStack,Image,Spacer,Text,VStack,WebView,useEffect,useRef,useState} from "scripting"
import {videoOK} from "./videoModel"

const errors:Record<number,string>={
  2:"视频参数无效",5:"此设备无法播放该格式",100:"视频已删除或设为私密",
  101:"发布者限制嵌入播放",150:"发布者限制嵌入播放",153:"未能验证播放器来源"
}
type Media={live?:boolean,height?:number,id:string,start?:number,end?:number,auto?:boolean,volume?:number,
  onStart?:()=>void,onEnd?:()=>void,onPosition?:(seconds:number)=>void,revision?:number}
export function mediaTarget(id:string,offset?:number,stop?:number){
  if(!videoOK(id))return
  const start=Number.isFinite(offset)?Math.max(0,Math.floor(offset!)):0
  const end=Number.isFinite(stop)&&Math.floor(stop!)>start?Math.floor(stop!):undefined
  return {start,end,url:"https://www.youtube.com/watch?v="+id+(start?"&t="+start+"s":"")}
}
export function frameHTML(id:string,offset?:number,stop?:number,auto=false,volume=0.12,token=0,live=false,alternate=false,origin?:"https://com.scripting.mac"|"https://com.scripting.ios"){
  const target=mediaTarget(id,offset,stop)
  if(!target)throw Error("无效视频编号")
  // Start the embed and API together. Retain API-created live frames on retry.
  const timing=live?"":"&start="+target.start+(target.end?"&end="+target.end:"")
  const host=alternate?"https://www.youtube-nocookie.com":"https://www.youtube.com"
  const src=host+"/embed/"+id+"?enablejsapi=1&playsinline=1&controls=1&fs=1"+timing+(origin?"&origin="+encodeURIComponent(origin):"")
  const screen=live&&alternate?'<div id="screen"></div>':'<iframe id="screen" title="YouTube" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen src="'+src+'"></iframe>'
  const config=JSON.stringify({id,host,token,live,origin,start:live?undefined:target.start,end:live?undefined:target.end,auto,volume:Math.round(100*Math.max(0,Math.min(1,volume)))})
  return '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="strict-origin-when-cross-origin"><link rel="preconnect" href="'+host+'"><link rel="preconnect" href="https://i.ytimg.com"><style>html,body,#screen{background:#09090B;margin:0;width:100%;height:100%;border:none;overflow:hidden}</style>'+screen+'<script>const cfg='+config+';'+
    'let player,ended=false,started=false,watch,checkpoint=-1;function report(code,seconds){window.webkit.messageHandlers.playback.postMessage({token:cfg.token,code:code,seconds:seconds||0})}'+
    'function finish(){if(!started||ended)return;ended=true;clearInterval(watch);player.pauseVideo();report(-2)}'+
    'function progress(force){if(!started||ended)return;const seconds=Math.floor(player.getCurrentTime());if(cfg.end&&seconds>=cfg.end){finish();return}if(force||Math.abs(seconds-checkpoint)>=3){checkpoint=seconds;report(-5,seconds)}}'+
    'function onYouTubeIframeAPIReady(){player=new YT.Player("screen",{host:cfg.host,videoId:cfg.id,playerVars:{playsinline:1,controls:1,fs:1,origin:cfg.origin},events:{'+
    'onReady:function(e){e.target.setVolume(cfg.volume);report(0);if(cfg.auto)e.target.playVideo()},'+
    'onError:function(e){clearInterval(watch);report(e.data)},onAutoplayBlocked:function(){report(-3)},'+
    'onStateChange:function(e){if(e.data===3&&!ended)report(-7);if(e.data===0)finish();if(e.data===1){if(ended)ended=false;started=true;report(-1);clearInterval(watch);watch=setInterval(function(){progress(false)},cfg.end?350:1500)}else{clearInterval(watch);if(e.data===2&&!ended){progress(true);report(-6)}}}'+
    '}})}</script><script src="https://www.youtube.com/iframe_api" onerror="report(-4)"></script>'
}

const limits={connect:15000,buffer:12000,progress:15000}
const liveStartup=24000,slowAfter=6000
type Event={code:number,seconds:number,token:number}
type Cursor={seconds:number,retried:boolean}
type Session={
  media:Media,cursor:Cursor,report:(message:string)=>void,
  status:(label:string)=>void,reconnect:()=>void
}

// One session owns one visible frame. Never let a disposed frame restart a clip.
export function watchPlayback({media,cursor,report,status,reconnect}:Session){
  let timer:number|undefined,phase="",closed=false,playing=false,wanted=!!media.auto
  let last=-1
  function cancel(){
    clearTimeout(timer)
    phase=""
  }
  function dispose(){closed=true;cancel()}
  function fail(message:string){
    cancel()
    playing=wanted=false
    status("")
    report(message)
  }
  function resume(){
    if(closed)return
    wanted=true
    report("")
    status("正在缓冲…")
    watch("buffer")
  }
  function stalled(){
    if(closed)return
    if(!cursor.retried&&wanted){
      cursor.retried=true
      dispose()
      reconnect()
    }else fail(media.live&&!playing?"直播未能起播，请重试或外部播放":"连接中断，请重新加载")
  }
  function watch(next:keyof typeof limits){
    if(phase===next)return
    cancel()
    phase=next
    timer=setTimeout(stalled,media.live&&!playing&&next==="buffer"?liveStartup:limits[next])
  }
  function event(code:number,seconds=0){
    if(closed)return
    if(code===0){
      cancel()
      if(wanted)watch("buffer")
      else status("")
    }else if(code===-7){
      if(!wanted)return
      if(playing)status("正在缓冲…")
      watch("buffer")
    }else if(code===-1){
      playing=wanted=true
      report("");status("")
      watch("progress")
      media.onStart?.()
    }else if(code===-5){
      if(!playing||!Number.isFinite(seconds)||seconds<0||last===seconds)return
      last=seconds
      if(!media.live&&(media.end===undefined||seconds<media.end)){
        cursor.seconds=seconds
        media.onPosition?.(seconds)
      }
      if(phase==="buffer")status("")
      cancel()
      watch("progress")
    }else if(code===-6||code===-2){
      playing=wanted=false
      cancel();status("")
      if(code===-2)media.onEnd?.()
    }else if(code===-4)stalled()
    else fail(code===-3?"自动播放受限，请点播放继续":errors[code]||"播放器加载失败，请重试")
  }
  watch("connect")
  return {event,dispose,resume,failed:()=>{if(phase==="connect")stalled()}}
}

type Feedback={report:(text:string)=>void,status:(text:string)=>void}
export function MediaStage(props:Media){
  const [attempt,reload]=useState(0)
  const target=mediaTarget(props.id,props.live?undefined:props.start,props.live?undefined:props.end)
  const cursor=useRef<Cursor>({seconds:target?.start||0,retried:false})
  const play=useRef<()=>void>()
  const feedback=useRef<Feedback>()
  if(!target)return <Text>没有有效的视频编号</Text>
  function reconnect(){reload(n=>n+1)}
  return <VStack spacing={0} frame={{maxWidth:"infinity"}}>
    <Frame play={play} key={props.id+":"+attempt} token={attempt+1} media={props} cursor={cursor.current}
      status={s=>feedback.current?.status(s)} report={s=>feedback.current?.report(s)} reconnect={reconnect}/>
    <Controls key={"controls"+attempt} feedback={feedback} play={play} reconnect={reconnect} media={props} cursor={cursor.current}/>
  </VStack>
}
function Controls({feedback,play,reconnect,media:props,cursor}:{feedback:{current?:Feedback},play:{current?:()=>void},reconnect:()=>void,media:Media,cursor:Cursor}){
  const [message,set]=useState("")
  const [status,show]=useState(cursor.retried?(props.live?"正在重新连接直播…":"正在恢复播放…"):"正在缓冲…")
  feedback.current={report:set,status:show}
  const [slow,setSlow]=useState(false)
  useEffect(()=>{
    setSlow(false)
    if(!status||message||cursor.retried)return
    const timer=setTimeout(()=>setSlow(true),slowAfter)
    return ()=>clearTimeout(timer)
  },[status,message])
  const blocked=message.startsWith("自动播放受限")
  const offerSwitch=!!status&&!message&&slow&&!cursor.retried
  const actionLabel=blocked?"播放":offerSwitch?"切换播放器":"重新加载"
  function retry(){
    if(blocked&&play.current){play.current();return}
    cursor.retried=offerSwitch
    reconnect()
  }
  if(!message&&!status)return <VStack/>
  return <HStack spacing={8} padding={{horizontal:12}} frame={{maxWidth:"infinity",height:44}}>
    <Text font={13} foregroundStyle="secondaryLabel" lineLimit={2} minScaleFactor={.85}>{message||status}</Text>
    <Spacer/>
    {(!!message||offerSwitch)&&<Button buttonStyle="plain" accessibilityLabel={actionLabel} action={retry}>
      <HStack spacing={5} frame={{minWidth:60,height:44}} contentShape="rect" foregroundStyle="#72CDFB">
        <Image systemName={blocked?"play.fill":"arrow.clockwise"} font={13}/>
        <Text font={13} lineLimit={1}>{actionLabel}</Text>
      </HStack>
    </Button>}
  </HStack>
}
function Frame(props:Session&{token:number,play:{current?:(()=>void)}}){
  const [web]=useState(()=>new WebViewController({allowsInlineMediaPlayback:true,allowsPictureInPictureMediaPlayback:true,mediaTypesRequiringUserActionForPlayback:"none"}))
  useEffect(()=>{
    const {media,cursor,token}=props
    const session=watchPlayback(props)
    let active=true
    props.play.current=()=>{
      session.resume()
      void web.evaluateJavaScript<boolean>("if (typeof player==='undefined'||!player?.playVideo) return false; player.playVideo();return true")
        .then(ok=>{if(!ok&&active)session.event(-4)})
        .catch(()=>{if(active)session.event(-4)})
    }
    web.shouldAllowRequest=async r=>r.navigationType!=="linkActivated"&&/^(https:|about:|data:)/.test(r.url)
    async function load(){
      await web.addScriptMessageHandler<Event>("playback",e=>{
        if(e?.token===token)session.event(e.code,e.seconds)
      })
      if(!active)return
      const origin=(Device as typeof Device & { isMac: boolean }).isMac?"https://com.scripting.mac":"https://com.scripting.ios"
      const html=frameHTML(media.id,cursor.seconds,media.end,media.auto,media.volume,token,media.live,cursor.retried,origin)
      const ok=await web.loadHTML(html,origin+"/")
      if(!ok)session.failed()
    }
    void load().catch(session.failed)
    return ()=>{active=false;props.play.current=undefined;session.dispose();web.dispose()}
  },[])
  return <WebView controller={web} frame={{height:props.media.height??202,maxWidth:"infinity"}} background="black"/>
}
