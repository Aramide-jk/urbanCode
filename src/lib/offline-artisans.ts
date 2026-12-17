export type CachedArtisan={id:string;project_id:string;full_name:string;trade:string;pay_basis:string;rate_ngn:number;rate_unit:string;active:boolean};
export type PendingArtisanWork={
  localId:string;userId:string;projectId:string;artisanId:string;workDate:string;description:string;units:number;
  idempotencyKey:string;status:"pending_sync"|"syncing"|"synced"|"failed"|"conflict";
  retryCount:number;nextRetryAt:number;lastError:string|null;serverId:string|null;createdAt:string;
};
const DB_NAME="urbancode-artisan-offline-v1";
const DB_VERSION=1;
const CACHE="artisans";
const QUEUE="work_queue";

function openDb():Promise<IDBDatabase>{
  if(typeof indexedDB==="undefined")return Promise.reject(new Error("Offline storage is unavailable in this browser."));
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(DB_NAME,DB_VERSION);
    request.onupgradeneeded=()=>{
      const db=request.result;
      if(!db.objectStoreNames.contains(CACHE))db.createObjectStore(CACHE,{keyPath:["userId","project_id","id"]});
      if(!db.objectStoreNames.contains(QUEUE))db.createObjectStore(QUEUE,{keyPath:"localId"});
    };
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error||new Error("Could not open offline artisan storage."));
    request.onblocked=()=>reject(new Error("Offline storage is busy in another UrbanCode tab."));
  });
}
function result<T>(request:IDBRequest<T>):Promise<T>{return new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error||new Error("Offline storage request failed."))})}
function completed(tx:IDBTransaction):Promise<void>{return new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error||new Error("Offline save failed."));tx.onabort=()=>reject(tx.error||new Error("Offline save was interrupted."))})}

export async function cacheArtisans(userId:string,projectId:string,artisans:CachedArtisan[]){
  const db=await openDb();try{
    const tx=db.transaction(CACHE,"readwrite"),store=tx.objectStore(CACHE);
    for(const artisan of artisans)store.put({...artisan,userId,project_id:projectId});
    await completed(tx);
  }finally{db.close()}
}
export async function getCachedArtisans(userId:string,projectId:string):Promise<CachedArtisan[]>{
  const db=await openDb();try{
    const tx=db.transaction(CACHE,"readonly"),rows=await result(tx.objectStore(CACHE).getAll()) as Array<CachedArtisan&{userId:string}>;
    return rows.filter(row=>row.userId===userId&&row.project_id===projectId);
  }finally{db.close()}
}
export async function saveArtisanWork(record:PendingArtisanWork){
  const db=await openDb();try{const tx=db.transaction(QUEUE,"readwrite");tx.objectStore(QUEUE).put(record);await completed(tx)}finally{db.close()}
}
export async function listArtisanWork(userId:string,projectId?:string):Promise<PendingArtisanWork[]>{
  const db=await openDb();try{
    const tx=db.transaction(QUEUE,"readonly"),rows=await result(tx.objectStore(QUEUE).getAll()) as PendingArtisanWork[];
    return rows.filter(row=>row.userId===userId&&(!projectId||row.projectId===projectId)).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  }finally{db.close()}
}
const active=new Map<string,Promise<{synced:number;conflicts:number;failed:number}>>();
export function syncArtisanWork(userId:string){
  const existing=active.get(userId);if(existing)return existing;
  const run=(async()=>{
    const count={synced:0,conflicts:0,failed:0};
    if(typeof navigator!=="undefined"&&!navigator.onLine)return count;
    const rows=(await listArtisanWork(userId)).filter(row=>row.status!=="synced"&&row.status!=="conflict"&&row.nextRetryAt<=Date.now());
    for(const row of rows){
      const syncing={...row,status:"syncing" as const};await saveArtisanWork(syncing);
      try{
        const response=await fetch("/api/artisans",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"work",artisanId:row.artisanId,workDate:row.workDate,description:row.description,units:row.units,idempotencyKey:row.idempotencyKey}),cache:"no-store"});
        const body=await response.json().catch(()=>({}));
        if(!response.ok){
          const error=new Error(body.error?.message||"Could not synchronize artisan work.") as Error&{status?:number};error.status=response.status;throw error;
        }
        await saveArtisanWork({...row,status:"synced",serverId:body.data?.id||null,lastError:null,retryCount:0,nextRetryAt:0});count.synced++;
      }catch(error){
        const status=(error as {status?:number}).status;
        const conflict=status===409||status===400||status===403;
        const retryCount=row.retryCount+1;
        await saveArtisanWork({...row,status:conflict?"conflict":"failed",retryCount,
          nextRetryAt:conflict?0:Date.now()+Math.min(300000,2000*2**Math.min(retryCount,7)),
          lastError:error instanceof Error?error.message:"Synchronization failed."});
        if(conflict)count.conflicts++;else count.failed++;
      }
    }
    return count;
  })().finally(()=>active.delete(userId));
  active.set(userId,run);return run;
}
