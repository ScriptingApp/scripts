import {orgKey,getOrg,orgs} from "./org"
import { Notification } from "scripting"
import type { Stream } from "./types"
import { loadFollowed,matchFollowed } from "./data"

export function alertsEnabled() { return Storage.get<boolean>("holo_alerts") !== false }
export function setAlerts(on:boolean) { Storage.set("holo_alerts",on) }
const shared={shared:true}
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
    const signature=Storage.get<string>(signatureKey,shared)??""
    let failed=false
    if(detect){
      const key=orgKey("follow_events_v2")
      const previous=Storage.get<string[]>(key)
      const seen=new Set(previous||[])
      const scheduled=new Map(signature.split("\n").map(line=>{
        const [id,time]=line.split("|")
        return [id,Number(time)] as const
      }))
      for(const s of current){
        const event=(s.isLive?"live:":"preview:")+s.id
        if(seen.has(event)||(!s.isLive&&(!s.start||s.start<=Date.now()||seen.has("live:"+s.id))))continue
        const elapsed=Date.now()-(scheduled.get(s.id)||0)
        // First snapshot is silent. Avoid a second banner immediately after the calendar alert.
        if(previous&&on&&alertsEnabled()&&!(s.isLive&&elapsed>=0&&elapsed<180000)){
          const ok=await Notification.schedule({...link(s),
            title:s.talent+(s.isLive?" 开播了":" 发布了直播预告"),
            subtitle:s.isLive?"正在直播":`${s.day} ${s.time} 开播`,
            body:s.title|| (s.isLive?"点击进入直播间":"点击查看直播预告")
          }).catch(()=>false)
          if(!ok){failed=true;continue}
        }
        seen.add(event)
      }
      Storage.set(key,[...seen].slice(-750))
    }
    if(!monitor){
      for(const org of orgs){
        if(org===owner)continue
        const others=Storage.get<string[]>(orgKey("followed_idols",org),shared)||[]
        if(others.length)for(const s of Storage.get<Stream[]>(orgKey("latest_streams",org),shared)||[]){
          if(others.includes(s.talent)&&!selected.has(s.id))selected.set(s.id,s)
        }
      }
      const candidates=on?[...selected.values()].filter(s=>!s.isLive&&s.start&&s.start>Date.now()+1000)
        .sort((a,b)=>a.start!-b.start!).slice(0,24):[]
      const entry=(s:Stream)=>`${s.id}|${s.start}`
      if(signature!==candidates.map(entry).join("\n")){
        await Notification.removeAllPendingsOfCurrentScript()
        const added:string[]=[]
        Storage.set(signatureKey,"",shared)
        for(const s of candidates){
          const d=new Date(s.start!)
          const components=new DateComponents()
          components.year=d.getFullYear();components.month=d.getMonth()+1;components.day=d.getDate()
          components.hour=d.getHours();components.minute=d.getMinutes();components.second=d.getSeconds()
          const ok=await Notification.schedule({...link(s),title:s.talent+" 到预定开播时间了",
            body:s.title||"点击查看直播间",trigger:new CalendarNotificationTrigger({dateMatching:components,repeats:false})
          }).catch(()=>false)
          if(ok)added.push(entry(s));else failed=true
        }
        Storage.set(signatureKey,added.join("\n"),shared)
      }
    }
    Storage.set("holo_alert_failed",failed)
  }).catch(()=>{Storage.set("holo_alert_failed",true)})
  return queue
}
