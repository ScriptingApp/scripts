import {Button,HStack,Image,ProgressView,SecureField,Spacer,Text,VStack,useState} from "scripting"
import {dex,dexKey,setDexKey,musicPath,reason} from "./dexClient"
export function DexAccess({changed,accent}:{changed:()=>void,accent:"#2674EF"|"#D90825"}){
  const [saved,setSaved]=useState(()=>!!dexKey())
  const [input,type]=useState("")
  const [message,setMessage]=useState("")
  const [loading,busy]=useState(false)
  const [confirm,setConfirm]=useState(false)
  async function connect(){
    if(loading)return
    const key=input.trim()||dexKey()
    if(!key){setMessage("请输入 Holodex API Key");return}
    busy(true);setMessage("");setConfirm(false)
    try{
      const data=await dex<{recommended?:{playlists?:unknown[]}}>(musicPath(),{key})
      if(!Array.isArray(data.recommended?.playlists)){setMessage("暂未收到歌单");return}
      if(input.trim()&&!setDexKey(key)){setMessage("钥匙串写入失败，请重试");return}
      setSaved(true);type("")
      setMessage(data.recommended.playlists.length+" 个推荐歌单")
      changed()
    }catch(e){setMessage(reason(e))}
    finally{busy(false)}
  }
  function disconnect(){
    if(!confirm){setConfirm(true);return}
    if(!setDexKey("")){setMessage("无法移除，请重试");return}
    setConfirm(false);setSaved(false);type("");setMessage("");changed()
  }
  return <VStack spacing={12} alignment="leading" padding={17} background="secondarySystemGroupedBackground" clipShape={{type:"rect",cornerRadius:20}}>
    <HStack><Image systemName="waveform" foregroundStyle={accent}/><Text font={18} fontWeight="bold">Musicdex</Text><Spacer/>{saved&&<Image systemName="checkmark.seal.fill" foregroundStyle={accent}/>}</HStack>
    <Text font={14} foregroundStyle="secondaryLabel">{saved?"已存入本机钥匙串":"输入个人 API Key，连接歌回、歌单和音乐资料。"}</Text>
    <SecureField title="Holodex API Key" prompt={saved?"更换 API Key":"Holodex API Key"} value={input} onChanged={v=>{type(v);setConfirm(false)}} disabled={loading}/>
    {loading?<ProgressView/>:<HStack>
      <Button title={input.trim()||!saved?"验证并保存":"检查连接"} buttonStyle="borderedProminent" tint={accent} action={()=>void connect()}/>
      <Spacer/>
      {saved?<Button buttonStyle="plain" title={confirm?"确认断开":"断开连接"} action={disconnect}/>:<Button title="获取 Key ↗" buttonStyle="plain" action={()=>void Safari.openURL("https://holodex.net/login")}/>}
    </HStack>}
    {!!message&&<Text font={14} foregroundStyle="secondaryLabel">{message}</Text>}
  </VStack>
}
