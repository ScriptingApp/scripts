import {Button,HStack,ProgressView,Text,VStack,WebView,ZStack,useColorScheme,useEffect,useState} from "scripting"

// The popout owns message delivery and scrolling. Only inspect readiness.
const readyScript=`
  if(location.hostname!=="www.youtube.com" || location.pathname!=="/live_chat")return false
  const list=document.querySelector("yt-live-chat-item-list-renderer")
  if(!list)return false
  let meta=document.querySelector('meta[name="viewport"]')
  if(!meta){
    meta=document.createElement("meta")
    meta.name="viewport"
    document.head.appendChild(meta)
  }
  meta.content="width=device-width, initial-scale=1"
  return true
`
const desktopSafari="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15"

export function LiveChat({id}:{id:string}){
  const [attempt,retry]=useState(0)
  return <Room key={id+":"+attempt} id={id} retry={()=>retry(n=>n+1)}/>
}

function Room({id,retry}:{id:string,retry:()=>void}){
  const [web]=useState(()=>new WebViewController({preferredContentMode:"desktop",ephemeral:true}))
  const [state,set]=useState<"loading"|"ready"|"failed">("loading")
  const dark=useColorScheme()==="dark"
  useEffect(()=>{
    let active=true
    web.setCustomUserAgent(desktopSafari)
    web.shouldAllowRequest=async r=>r.navigationType!=="linkActivated"&&/^(https:|about:|data:)/.test(r.url)
    const deadline=setTimeout(()=>finish("failed"),20000)
    let timer=setTimeout(check,600)
    function finish(result:"ready"|"failed"){
      if(!active)return
      active=false
      clearTimeout(deadline)
      clearTimeout(timer)
      set(result)
    }
    async function check(){
      if(!active)return
      const ready=await web.evaluateJavaScript<boolean>(readyScript).catch(()=>false)
      if(ready)finish("ready")
      else if(active)timer=setTimeout(check,700)
    }
    void web.loadURL("https://www.youtube.com/live_chat?is_popout=1&hl=zh-CN&v="+encodeURIComponent(id))
      .catch(()=>finish("failed"))
    return ()=>{active=false;clearTimeout(timer);clearTimeout(deadline);web.dispose()}
  },[web,id])
  useEffect(()=>{
    if(state==="ready")void web.evaluateJavaScript("document.documentElement.toggleAttribute('dark',"+dark+")").catch(()=>{})
  },[state,dark,web])
  return <ZStack frame={{maxWidth:"infinity",maxHeight:"infinity"}} clipped>
    <WebView controller={web} frame={{maxWidth:"infinity",maxHeight:"infinity"}}
      animation={{animation:Animation.easeOut(.18),value:state==="ready"}} opacity={state==="ready"?1:0} accessibilityHidden={state!=="ready"} allowsHitTesting={state==="ready"}/>
    {state==="loading"&&<HStack><ProgressView/><Text font={14} foregroundStyle="secondaryLabel">正在连接弹幕…</Text></HStack>}
    {state==="failed"&&<VStack spacing={8}><Text foregroundStyle="secondaryLabel">暂时无法显示弹幕</Text><Button title="重试" action={retry}/></VStack>}
  </ZStack>
}
