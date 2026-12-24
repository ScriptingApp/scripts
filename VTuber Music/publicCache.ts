// Separate buckets keep large artist catalogues from evicting small release details.
// Only publicly resolved records belong here, never raw searches or playback URLs.
export function publicCache<T>(name:string,cap:number,valid:(value:T)=>boolean,age=7*86400000){
  const key="vt_music_cache_v1_"+name
  type Record={at:number,value:T}
  const data=new Map<string,Record>()
  let ready=false
  function restore(){
    if(ready)return
    ready=true
    try{
      const pairs=Storage.get<[string,Record][]>(key)
      if(!Array.isArray(pairs))return
      for(const pair of pairs.slice(-cap)){
        if(!Array.isArray(pair))continue
        const [id,e]=pair
        if(typeof id!=="string"||!id||!e||!Number.isFinite(e.at)||e.at>Date.now()||Date.now()-e.at>=age)continue
        try{if(valid(e.value))data.set(id,e)}catch{}
      }
    }catch{}
  }
  return {
    get(id:string){
      restore()
      const e=data.get(id)
      if(e&&e.at<=Date.now()&&Date.now()-e.at<age)return e
    },
    put(id:string,value:T){
      restore()
      try{
        if(!id||!valid(value))return
        data.delete(id)
        data.set(id,{at:Date.now(),value})
        while(data.size>cap)data.delete(data.keys().next().value!)
        Storage.set(key,[...data])
      }catch{}
    }
  }
}
