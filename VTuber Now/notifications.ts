import {orgKey,getOrg,orgs} from "./org"
import { Notification } from "scripting"
import type { Stream } from "./types"
import { loadFollowed,matchFollowed } from "./data"

const shared={shared:true}
const alertKey="holo_alerts"
export function alertsEnabled() {
  return (Storage.get<boolean>(alertKey,shared)??Storage.get<boolean>(alertKey))!==false
}
export function setAlerts(on:boolean) {
  Storage.set(alertKey,on,shared)
  Storage.set(alertKey,on)
}
const signatureKey="follow_notification_signature"
function link(s:Stream){
  return {threadIdentifier:"hololive-followed",userInfo:{videoID:s.id,talent:s.talent},
    tapAction:{type:"openURL" as const,url:s.url}}
}

// Serialize refreshes and follow edits so an older rebuild can't restore cancelled alerts.
let queue=Promise.resolve()
export function syncFollowNotifications(streams:Stream[],detect=false,monitor=false){
  const owner=getOrg()
  queue=queue.then(async()=>{
    if(owner!==getOrg())return
    const names=new Set(loadFollowed())
    const selected=new Map<string,Stream>()
    for(const s of matchFollowed(streams,[...names]))if(names.has(s.talent)&&!selected.get(s.id)?.isLive)selected.set(s.id,s)
    const current=[...selected.values()]
    const on=alertsEnabled()
    if(!monitor&&Storage.get(alertKey,shared)==null)Storage.set(alertKey,on,shared)
    const signature=Storage.get<string>(signatureKey,shared)??""
    let failed=false
    if(detect){
      const key=orgKey("follow_events_v2")
      const previous=Storage.get<string[]>(key,shared)??Storage.get<string[]>(key)
      const seen=new Set(previous||[])
      const scheduled=new Map(signature.split("\n").map(line=>{
        const [id,time]=line.split("|")
        return [id,Number(time)] as const
      }))
      for(const s of current){
        const event=(s.isLive?"live:":"preview:")+s.id
        if(seen.has(event)||(!s.isLive&&(!s.start||s.start<=Date.now()||seen.has("live:"+s.id))))continue
        const due=scheduled.get(s.id)
        // First snapshot is silent. A due reminder already covered this stream, even after a long absence.
        if(previous&&on&&alertsEnabled()&&!(s.isLive&&due&&due<=Date.now())){
          const ok=await Notification.schedule({...link(s),
            title:s.talent+(s.isLive?" 开播了":" 发布了直播预告"),
            subtitle:s.isLive?"正在直播":`${s.day} ${s.time} 开播`,
            body:s.title|| (s.isLive?"点击进入直播间":"点击查看直播预告")
          }).catch(()=>false)
          if(!ok){failed=true;continue}
        }
        seen.add(event)
      }
      Storage.set(key,[...seen].slice(-750),shared)
    }
    if(!monitor){
      for(const org of orgs){
        if(org===owner)continue
        const others=Storage.get<string[]>(orgKey("followed_idols",org),shared)||[]
        const byChannel=Storage.get<Record<string,string>>(orgKey("follow_channel_ids",org),shared)||{}
        if(others.length)for(const s of Storage.get<Stream[]>(orgKey("latest_streams",org),shared)||[]){
          if((others.includes(s.talent)||others.some(n=>s.channel&&byChannel[n]===s.channel))&&!selected.has(s.id))selected.set(s.id,s)
        }
      }
      const candidates=on?[...selected.values()].filter(s=>!s.isLive&&s.start&&s.start>Date.now()+1000)
        .sort((a,b)=>a.start!-b.start!).slice(0,24):[]
      const entry=(s:Stream)=>`${s.id}|${s.start}`
      // OS requests can disappear independently of local storage. Keep unrelated
      // notifications and unchanged reminders intact, including during a reschedule.
      const pending=await Notification.getAllPendingsOfCurrentScript().catch(()=>null)
      if(!pending&&signature)throw Error("无法核对待发提醒")
      if(owner!==getOrg()||on!==alertsEnabled())return
      const wanted=new Set(candidates.map(entry))
      const kept=new Set<string>(),remove:string[]=[]
      const legacy=new Map(signature.split("\n").map(k=>[k.split("|")[0],k]))
      for(const r of pending||[]){
        const info=r.content.userInfo
        if(!r.trigger||r.content.threadIdentifier!=="hololive-followed"||!info?.videoID)continue
        const k=info.start?info.videoID+"|"+info.start:legacy.get(info.videoID)
        if(k&&wanted.has(k)&&!kept.has(k))kept.add(k)
        else remove.push(r.identifier)
      }
      if(remove.length)await Notification.removePendings(remove)
      const added:string[]=[]
      for(const s of candidates){
        if(owner!==getOrg()||!alertsEnabled())return
        if(kept.has(entry(s))){added.push(entry(s));continue}
        const seconds=Math.ceil((s.start!-Date.now())/1000)
        if(seconds<=0)continue
        const base=link(s)
        const ok=await Notification.schedule({...base,userInfo:{...base.userInfo,start:s.start},
          title:s.talent+" 到预定开播时间了",body:s.title||"点击查看直播间",
          trigger:new TimeIntervalNotificationTrigger({timeInterval:seconds,repeats:false})
        }).catch(()=>false)
        if(ok)added.push(entry(s));else failed=true
      }
      Storage.set(signatureKey,added.join("\n"),shared)
    }
    Storage.set("holo_alert_failed",failed)
  }).catch(()=>{Storage.set("holo_alert_failed",true)})
  return queue
}
