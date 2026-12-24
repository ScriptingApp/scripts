import type { Stream } from "./types"
const pad = (n:number) => String(n).padStart(2,"0")
export function clock(ms:number) {
  const d = new Date(ms)
  return pad(d.getHours())+":"+pad(d.getMinutes())
}
export function day(ms:number) {
  const d = new Date(ms)
  return pad(d.getMonth()+1)+"/"+pad(d.getDate())
}
export function parseSchedule(html:string, now=Date.now(), catalog?:Map<string,string>,samples?:Map<string,string>):Stream[] {
  const items = new Map<string,Stream>()
  let recognized = 0
  for (const match of html.matchAll(/<a\s+href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const [,id,attrs,body] = match
    const start = Date.parse(body.match(/data-start-time="([^"]+)"/)?.[1] || "")
    const talent = body.match(/class="[^"]*\bname"[^>]*>([^<]+)</)?.[1].trim().replace(/&amp;/g,"&")
    if (!Number.isFinite(start) || !talent) continue
    recognized++
    const isLive = /border:\s*\d+px\s+red\s+solid/i.test(attrs) || /配信中|>LIVE</i.test(body)
    const avatar = body.match(/<img[^>]+src="(https:\/\/yt3\.[^"]+)"/)?.[1] || ""
    samples?.set(talent,id)
    if(avatar) catalog?.set(talent,avatar)
    if (!isLive && start <= now) continue
    items.set(id,{id,talent,avatar,start,isLive,day:day(start),time:clock(start),title:"",
      url:"https://www.youtube.com/watch?v="+id,thumbnail:"https://i.ytimg.com/vi/"+id+"/mqdefault.jpg"})
  }
  if (!recognized) throw Error("未识别到官方日程")
  return [...items.values()].sort((a,b)=>Number(b.isLive)-Number(a.isLive)||a.start!-b.start!)
}
