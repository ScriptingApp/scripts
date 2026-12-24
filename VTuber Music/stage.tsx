import {AppEvents,Button,HStack,Image,Spacer,Text,VStack,WebView,useEffect,useRef,useState} from "scripting"
import {videoOK} from "./musicModel"

export const isMacHost=!!(Device as typeof Device & {isMac?:boolean}).isMac
const errors:Record<number,string>={
  2:"视频参数无效",5:"此设备无法播放该格式",100:"视频已删除或设为私密",
  101:"发布者限制嵌入播放",150:"发布者限制嵌入播放",153:"未能验证播放器来源"
}
type Media={resumeOnReturn?:boolean,retry?:{current?:()=>void},onBuffer?:(text:string)=>void,clipStart?:number,onMessage?:(text:string)=>void,height?:number,id:string,start?:number,end?:number,auto?:boolean,volume?:number,
  control?:{current?:(play:boolean|number|"restoreSound")=>void},onPause?:()=>void,onStart?:()=>void,onEnd?:()=>void,onPosition?:(seconds:number)=>void,revision?:number}
export function mediaTarget(id:string,offset?:number,stop?:number){
  if(!videoOK(id))return
  const start=Number.isFinite(offset)?Math.max(0,Math.floor(offset!)):0
  const end=Number.isFinite(stop)&&Math.floor(stop!)>start?Math.floor(stop!):undefined
  return {start,end,url:"https://www.youtube.com/watch?v="+id+(start?"&t="+start+"s":"")}
}
export function frameHTML(id:string,offset?:number,stop?:number,auto=false,volume=1,token=0,parallel=true){
  const target=mediaTarget(id,offset,stop)
  if(!target)throw Error("无效视频编号")
  const config=JSON.stringify({id,token,start:target.start,end:target.end,auto,volume:Math.round(100*Math.max(0,Math.min(1,volume)))})
  // Start the official embed and its JS controller together. Never autoplay before volume is set.
  const embed="https://www.youtube.com/embed/"+id+"?enablejsapi=1&playsinline=1&controls=1&start="+target.start+
    (target.end?"&end="+target.end:"")
  const screen=parallel?'<iframe id="screen" title="YouTube" allow="autoplay; encrypted-media; fullscreen" allowfullscreen src="'+embed+'"></iframe>':'<div id="screen"></div>'
  return `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="strict-origin-when-cross-origin">
<link rel="preconnect" href="https://www.youtube.com">
<link rel="preconnect" href="https://i.ytimg.com">
<style>html,body,#screen{background:#09090B;margin:0;width:100%;height:100%;border:none;overflow:hidden}</style>
${screen}<script>
let cfg=${config},player,ready=false,ended=false,started=false,watch,checkpoint=-1
function report(code,seconds){
  window.webkit.messageHandlers.playback.postMessage({token:cfg.token,code,seconds:seconds||0,at:Date.now()})
}
function finish(){
  if(!started||ended)return
  ended=true
  clearInterval(watch)
  player.pauseVideo()
  report(-2)
}
function progress(force){
  if(!started||ended)return
  const seconds=Math.floor(player.getCurrentTime())
  if(cfg.end&&seconds>=cfg.end){finish();return}
  if(force||Math.abs(seconds-checkpoint)>=3){checkpoint=seconds;report(-5,seconds)}
}
// Unity gain by default. Do not override a user's MV volume on progress or buffering.
function restoreSound(target,reset=false){
  try{
    if(reset||target.getVolume?.()===0)target.setVolume(cfg.volume)
  }catch{}
  try{
    if(cfg.volume>0&&(reset||target.isMuted?.()))target.unMute?.()
  }catch{}
}
function switchTrack(next){
  if(!ready||next.token<=cfg.token)return false
  clearInterval(watch)
  cfg={...next,volume:cfg.volume}
  started=ended=false
  checkpoint=-1
  const target={videoId:cfg.id,startSeconds:cfg.start}
  if(cfg.end)target.endSeconds=cfg.end
  report(0)
  if(cfg.auto){restoreSound(player);player.loadVideoById(target)}
  else player.cueVideoById(target)
  return true
}
function stateChanged(e){
  if(ended||e.data!==e.target.getPlayerState())return
  const id=e.target.getVideoData?.()?.video_id
  if(id&&id!==cfg.id)return
  clearInterval(watch)
  if(e.data===3)report(-7)
  if(e.data===0)finish()
  if(e.data===1){
    started=true
    report(-1)
    progress(true)
    if(!ended)watch=setInterval(()=>progress(false),cfg.end?350:1500)
  }else if(e.data===2&&started){
    progress(true)
    if(!ended)report(-6)
  }
}
function onYouTubeIframeAPIReady(){
  player=new YT.Player("screen",{videoId:cfg.id,playerVars:{playsinline:1,start:cfg.start,end:cfg.end,controls:1,fs:1},events:{
    onReady(e){ready=true;restoreSound(e.target,true);report(0);if(cfg.auto)e.target.playVideo()},
    onError(e){clearInterval(watch);report(e.data)},
    onAutoplayBlocked(){report(-3)},
    onStateChange:stateChanged
  }})
}
</script><script src="https://www.youtube.com/iframe_api" onerror="report(-4)"></script>`

}

export function MediaStage(props:Media){
  const [message,set]=useState("")
  const [attempt,reload]=useState(0)
  const target=mediaTarget(props.id,props.start,props.end)
  const cursor=useRef({revision:props.revision,id:props.id,seconds:target?.start||0})
  if(cursor.current.revision!==props.revision||cursor.current.id!==props.id)
    cursor.current={revision:props.revision,id:props.id,seconds:target?.start||0}
  const latest=useRef(props)
  latest.current=props
  useEffect(()=>{latest.current.onMessage?.(message)},[message])
  function retry(){set("");reload(i=>i+1)}
  useEffect(()=>{
    const ref=props.retry
    if(ref)ref.current=retry
    return ()=>{if(ref)ref.current=undefined}
  },[props.retry])
  useEffect(()=>{
    if(!target)latest.current.onMessage?.("没有有效的视频编号")
  },[props.id,props.revision])
  if(!target)return <Text>没有有效的视频编号</Text>
  return <VStack spacing={0} frame={{maxWidth:"infinity"}}>
    <Frame key={attempt?"youtube-frame-"+attempt:"youtube-frame"} cursor={cursor} height={props.height} revision={[props.id,target.start,target.end,props.revision,attempt].join(":")} latest={latest} report={set}/>
    {!!message&&<Text font={13} foregroundStyle="secondaryLabel" lineLimit={2}>{message}</Text>}
    {!!message&&<HStack padding={{horizontal:10}}>
      <Button buttonStyle="plain" accessibilityLabel="重新加载" action={retry}>
        <HStack spacing={6} frame={{height:36}} contentShape="rect"><Image systemName="arrow.clockwise" font={14}/><Text font={13}>重新加载</Text></HStack>
      </Button>
      <Spacer/>
      {<Button buttonStyle="plain" accessibilityLabel="外部播放" action={async()=>{
        const dst=mediaTarget(props.id,cursor.current.seconds,props.end)
        if(!dst||!await Safari.openURL(dst.url).catch(()=>false))await Dialog.alert("未能打开 YouTube")
      }}>
        <HStack spacing={6} frame={{height:36}} contentShape="rect"><Text font={13}>外部播放</Text><Image systemName="arrow.up.right" font={13}/></HStack>
      </Button>}
    </HStack>}
  </VStack>
}
const switchPauseWindowMs=300
const mountDelays=[24,48,96,160,260,400,620]
const deadlines={connect:15000,buffer:12000,progress:14000}
type PlaybackEvent={token:number,code:number,seconds:number,at:number}
// Shared by all scripts. Serialize changes and never deactivate the host.
let audioQueue=Promise.resolve(), ownsCategory=false
async function plainCategory(category:'soloAmbient'|'playback'){
  const a=SharedAudioSession
  return await a.mode==='default' && await a.routeSharingPolicy==='default' &&
    !(await a.categoryOptions).length && await a.category===category
}
function audioChange(alive?:()=>boolean){
  audioQueue=audioQueue.then(async()=>{
    const a=SharedAudioSession
    if(!alive){
      if(ownsCategory&&await plainCategory('playback'))await a.setCategory('soloAmbient',[])
      ownsCategory=false
      return
    }
    if(!alive())return
    if(!await plainCategory('soloAmbient')){
      return
    }
    if(!alive())return
    await a.setCategory('playback',[])
    ownsCategory=true
    if(alive()){
      await a.setActive(true)
    }
  }).catch(()=>{})
}
type ExitSample={pauseAt?:number,at:number,background:boolean,earlyPause:boolean,pauses:number,token:number}
function syncReturn(web:WebViewController,sample:ExitSample,ended:boolean,sync:(pos:number,state:number)=>void){
  if(ended)return
  void web.callAsyncJavaScript<{seconds:number,state:number}|null>(
    "if(cfg.token!==expected || !player?.getCurrentTime)return null;return {seconds:player.getCurrentTime(),state:player.getPlayerState()}",
    {expected:sample.token}
  ).then(value=>{
    if(!value||!Number.isFinite(value.seconds))return
    sync(value.seconds,value.state)
  }).catch(()=>{})
}
function Frame({height,latest,report,revision,cursor}:{height?:number,latest:{current:Media},report:(s:string)=>void,revision:string,cursor:{current:{seconds:number}}}){
  const [web]=useState(()=>new WebViewController({allowsInlineMediaPlayback:true,allowsPictureInPictureMediaPlayback:false,mediaTypesRequiringUserActionForPlayback:"none"}))
  const [binding,rebind]=useState(0)
  const generation=useRef(0),ready=useRef<Promise<void>>()
  const interrupted=useRef(false),pageReady=useRef(false)
  const receive=useRef<(event:PlaybackEvent)=>void>()
  useEffect(()=>{
    web.shouldAllowRequest=async r=>r.navigationType!=="linkActivated"&&/^(https:|about:|data:)/.test(r.url)
    ready.current=web.addScriptMessageHandler<PlaybackEvent>("playback",event=>receive.current?.(event))
    const terminated=()=>{
      pageReady.current=false
      receive.current?.({token:generation.current,code:-8,seconds:0,at:Date.now()})
    }
    void web.addEventListener?.("webContentProcessTerminated",terminated).catch(()=>{})
    const interrupt=()=>{interrupted.current=true}
    if(!isMacHost)SharedAudioSession.addInterruptionListener(interrupt)
    return ()=>{
      if(!isMacHost){SharedAudioSession.removeInterruptionListener(interrupt);audioChange()}
      web.dispose()
    }
  },[])
  useEffect(()=>{
    const control=latest.current.control
    let timer:number|undefined, retried=false, playing=false, wanted=!!latest.current.auto
    let phase="",last=-1,foreground=true,endedOffscreen=false
    let stalledSince=0
    let exit:ExitSample|undefined,pausedAt=0
    let epoch=0
    let returning=false,reattaching=false,linkAttempt=0
    // A synchronous snapshot may still describe the previous layout pass.
    // Only rebind the native view once, keeping the controller and its page.
    async function attached(token:number){
      const attempt=++linkAttempt
      const valid=()=>generation.current===token&&attempt===linkAttempt&&foreground&&!web.isDisposed
      if(web.isDisposed){stop("播放器已关闭，请重试");return false}
      if(!valid())return false
      if(isMacHost||web.isAttached)return true
      status("正在连接播放器…")
      for(const delay of mountDelays){
        await new Promise<void>(resolve=>setTimeout(resolve,delay))
        if(!valid())return false
        if(web.isAttached)return true
        const state=await web.getState().catch(()=>undefined)
        if(!valid())return false
        if(state?.isAttached)return true
        if(delay===160)rebind(i=>i+1)
      }
      stop("播放器连接失败，请重试")
      return false
    }
    async function reconnect(token:number){
      if(reattaching||!wanted||!foreground||interrupted.current)return
      reattaching=true
      cancel()
      const ok=await attached(token)
      reattaching=false
      if(!ok||!wanted||!foreground||interrupted.current||generation.current!==token)return
      if(!pageReady.current){void load();return}
      control?.current?.(true)
    }
    function resumeAfterReturn(sample:ExitSample){
      if(sample.earlyPause||!latest.current.resumeOnReturn||!foreground||interrupted.current||
         sample.token!==generation.current||sample.pauses!==1||sample.pauseAt===undefined||
         Math.abs(sample.pauseAt-sample.at)>switchPauseWindowMs||!control?.current)return
      returning=true
      control.current(true)
    }
    function sceneChanged(state:string){
      const stamp=++epoch
      // Inactive can precede both backgrounding and the player's pause event.
      if(state!=="active"&&foreground&&((playing&&wanted)||Date.now()-pausedAt<1500))
        exit={at:Date.now(),background:false,earlyPause:!playing,pauseAt:playing?undefined:pausedAt,pauses:playing?0:1,token:generation.current}
      if(state==="background"&&exit){exit.background=true;exit.at=Date.now()}
      if(state==="active"&&exit){
        const sample=exit
        if(sample.background)syncReturn(web,sample,endedOffscreen,(pos,state)=>{
          if(epoch!==stamp||!foreground||!(state===1||state===2))return
          save(Math.floor(pos))
          if(state===2){
            if(playing)stop("")
            resumeAfterReturn(sample)
          }else if(!playing){
            playing=wanted=true
            status("");report("");latest.current.onStart?.();watch("progress")
          }
        })
        exit=undefined
      }
      if(foreground===(state==="active"))return
      stalledSince=0
      foreground=state==="active"
      if(!foreground){returning=false;cancel();return}
      if(endedOffscreen){endedOffscreen=false;latest.current.onEnd?.();return}
      if(wanted)watch(playing?"progress":"buffer")
    }
    const scenes=isMacHost?undefined:AppEvents?.scenePhase
    scenes?.addListener(sceneChanged)
    function cancel(){
      clearTimeout(timer)
      phase=""
    }
    function status(text:string){latest.current.onBuffer?.(text)}
    function stop(message:string){
      linkAttempt++
      cancel()
      returning=false
      stalledSince=0
      wanted=playing=false
      status("")
      latest.current.onPause?.()
      report(message)
    }
    function recover(token:number){
      if(token!==generation.current||!foreground)return
      if(returning){stop("自动播放受限，请点播放键继续");return}
      if(!isMacHost&&!web.isAttached&&!retried&&wanted&&!interrupted.current&&!reattaching){
        retried=true
        void reconnect(token)
        return
      }
      if(wanted&&!retried){
        retried=true
        void load()
      }else stop(phase==="connect"?"播放器连接超时，请重新加载":phase==="progress"?"播放进度停滞，请重新加载":"缓冲超时，请重新加载")
    }
    function watch(next:keyof typeof deadlines){
      // Repeated buffering notifications do not imply progress.
      if(!foreground||phase===next)return
      cancel()
      phase=next
      const token=generation.current
      // Alternating PLAYING and BUFFERING events without advancing time
      // must not renew the deadline indefinitely.
      if(!stalledSince)stalledSince=Date.now()
      const remaining=deadlines.connect-(Date.now()-stalledSince)
      timer=setTimeout(()=>recover(token),Math.max(0,Math.min(deadlines[next],remaining)))
    }
    function save(seconds:number){
      const {clipStart=0,end}=latest.current
      if(!Number.isFinite(seconds)||seconds<clipStart||(end!==undefined&&seconds>=end))return
      cursor.current.seconds=seconds
      latest.current.onPosition?.(seconds)
    }
    receive.current=event=>{
      if(event?.token!==generation.current)return
      const {code,seconds,token}=event
      epoch++
      if(code===-6){
        if(exit){exit.pauses++;exit.pauseAt=event.at||Date.now()}
        else if(foreground&&playing&&wanted)pausedAt=event.at||Date.now()
      }
      if(code===0){
        if(phase==="connect")stalledSince=0
        pageReady.current=true
        cancel()
        if(wanted)watch("buffer")
        return
      }
      if(code===-7){
        if(wanted){
          status(retried?"正在重新缓冲…":"正在缓冲…")
          watch("buffer")
        }
        return
      }
      if(code===-5){
        if(seconds!==last&&Number.isFinite(seconds)){
          last=seconds
          stalledSince=0
          save(seconds)
          if(playing&&wanted){cancel();status("");watch("progress")}
        }
        return
      }
      if(code===-1){
        if(!isMacHost&&foreground)audioChange(()=>foreground&&playing&&generation.current===token)
        pausedAt=0
        returning=false
        if(foreground)interrupted.current=false
        wanted=playing=true
        report("");status("");watch("progress")
        latest.current.onStart?.()
        return
      }
      if(code===-2){
        cancel();returning=false;wanted=playing=false;status("")
        if(foreground)latest.current.onEnd?.()
        else endedOffscreen=true
        return
      }
      if(code===-6){
        if(reattaching&&wanted)return
        if(!isMacHost&&foreground&&playing&&wanted&&!web.isAttached&&!interrupted.current){
          playing=false
          latest.current.onPause?.()
          void reconnect(token)
          return
        }
        if(playing||wanted)stop("")
        return
      }
      if(code===-8){stop("播放器已断开，请重新加载");return}
      if(code===-4){recover(token);return}
      stop(code===-3?"自动播放受限，请点播放键继续":errors[code]||"播放器加载失败，请重试")
    }
    if(control)control.current=play=>{
      if(play==="restoreSound"){
        const token=generation.current
        void web.evaluateJavaScript("if(cfg.token==="+token+" && ready)restoreSound(player,true);true")
          .catch(()=>{if(generation.current===token)report("声音恢复失败，请重试")})
        return
      }
      pausedAt=0;exit=undefined
      if(play!==true)returning=false
      epoch++
      const token=generation.current
      if(play===false){linkAttempt++;playing=false;latest.current.onPause?.()}
      if(typeof play==="number"){
        save(Math.floor(play))
        if(wanted)watch("buffer")
      }else if(play){
        wanted=true
        report("");status("正在缓冲…");watch("buffer")
      }else{
        wanted=false
        stalledSince=0
        cancel();status("")
      }
      const checkVisible=returning?" && !document.hidden && player.getPlayerState()===2":""
      const command=typeof play==="number"?"seekTo("+Math.floor(play)+",true)":play?"playVideo()":"pauseVideo()"
      const sound=play===true&&!returning?"restoreSound(player);":""
      const send=()=>web.evaluateJavaScript("if(cfg.token==="+token+" && player && player.playVideo"+checkVisible+"){"+sound+"player."+command+";}true")
        .catch(()=>{if(generation.current===token)stop("播放器未响应，请重新加载")})
      if(play===true&&!isMacHost&&!web.isAttached){
        void attached(token).then(ok=>{if(ok&&generation.current===token&&foreground&&wanted)void send()})
      }else void send()
    }
    async function load(){
      epoch++
      const token=++generation.current
      cancel()
      playing=false
      last=-1
      stalledSince=0
      report("")
      if(retried)latest.current.onPause?.()
      status(retried?"正在重新连接…":"正在缓冲…")
      watch("connect")
      try{
        await ready.current
        if(generation.current!==token||!await attached(token)||generation.current!==token)return
        const {id,end,volume}=latest.current
        // Keep the iframe, its API connection and the user's playback session.
        if(pageReady.current&&!retried){
          const target=mediaTarget(id,cursor.current.seconds,end)!
          const next={id,token,start:target.start,end:target.end??null,auto:wanted}
          const switched=await web.callAsyncJavaScript<boolean>(
            "return typeof switchTrack==='function' && switchTrack(next)",{next}
          ).catch(()=>false)
          if(generation.current!==token||switched)return
        }
        pageReady.current=false
        const ok=await web.loadHTML(frameHTML(id,cursor.current.seconds,end,wanted,volume,token,!retried),isMacHost?"https://com.scripting.mac/":"https://com.scripting.ios/")
        if(generation.current===token&&!ok&&phase==="connect")recover(token)
      }catch{if(phase==="connect")recover(token)}
    }
    void load()
    return ()=>{
      epoch++
      scenes?.removeListener(sceneChanged)
      if(control)control.current=undefined
      receive.current=undefined
      generation.current++
      cancel()
    }
  },[revision])
  return <WebView key={"web-"+binding} controller={web} frame={{height:height??202,maxWidth:"infinity"}} background="black"/>
}
