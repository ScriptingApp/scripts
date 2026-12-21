export const orgs=["Hololive","Nijisanji","774inc","Riot Music","KAMITSUBAKI","GuildCQ","ReAcT","Independents"]
const key="vt_now_org_v1"
export function readOrg(){
  try{const v=Storage.get<string>(key,{shared:true});if(v&&orgs.includes(v))return v}catch{}
  return orgs[0]
}
let selected=readOrg()
export function restoreOrg(){selected=readOrg()}
export const getOrg=()=>selected
export const isHolo=()=>selected===orgs[0]
export const orgLabel=(o:string)=>o==="Nijisanji"?"彩虹社":o==="Independents"?"个人势":o
export const orgKey=(k:string,o=selected)=>o===orgs[0]?k:o+"::"+k
export function chooseOrg(o:string){
  if(!orgs.includes(o)||o===selected)return
  Storage.set(key,o,{shared:true})
  selected=o
}
