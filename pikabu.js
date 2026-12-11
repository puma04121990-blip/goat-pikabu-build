'use strict';
// This adapter is only invoked by the hosted Pikabu build, inside its iframe.
const PikabuProgress=(()=>{
 const key='goat-evolution-pikabu-v1',hosted=document.currentScript?.dataset.host==='pikabu';
 let sdk=null, conflict=false, ready=false, lastWrite=0, pending=null, timer=0, notice=()=>{};
 function warn(reason){
  reason=reason?.reason??reason;
  if(reason==='REVISION_CONFLICT'){conflict=true;pending=null;clearTimeout(timer);}
  notice(conflict?'Конфликт сохранения. Открой игру заново, чтобы загрузить актуальный прогресс.':'Облачная запись не подтверждена.');
 }
 function drain(){
  clearTimeout(timer);timer=0;
  if(!sdk||conflict||!pending)return;
  try {sdk.storage.set(key,JSON.parse(pending));pending=null;lastWrite=Date.now();}
  catch {warn('NETWORK_ERROR');}
 }
 async function start(onNotice){
  notice=onNotice;
  if(!hosted||window.parent===window)return;
  let timeout;
  const init=new Promise((resolve,reject)=>{
   const el=document.createElement('script');
   el.async=true;el.src='https://games.pikabu.ru/sdk/sdk.js';
   el.addEventListener('load',()=>Promise.resolve().then(()=>window.PkbSDK.init()).then(resolve,reject),{once:true});
   el.addEventListener('error',reject,{once:true});
   document.head.append(el);
  });
  try {
   const candidate=await Promise.race([init,new Promise(resolve=>{timeout=setTimeout(()=>resolve(null),4000);})]);
   if(!candidate){notice('Облако недоступно. Прогресс хранится в браузере.');return;}
   if(!candidate.storage||typeof candidate.storage.get!=='function'||typeof candidate.storage.set!=='function')throw new Error('SDK storage unavailable');
   sdk=candidate;sdk.on?.('storageSaveError',warn);
  } catch {notice('Облако недоступно. Прогресс хранится в браузере.');}
  finally{clearTimeout(timeout);}
 }
 function load(catalog){
  const q=sdk.storage.get(key);
  if(q==null)return {state:freshProgress(),recovered:false};
  if(!saveObject(q)||!Object.hasOwn(q,'xp')||!Object.hasOwn(q,'savedAt'))throw new Error('Invalid cloud progress');
  return {state:normalizeProgress(q,freshProgress(),catalog,Date.now()),recovered:false};
 }
 function save(state,quiet){
  if(conflict)return false;
  pending=JSON.stringify(state);
  if(!quiet||Date.now()-lastWrite>=5000)drain();
  else if(!timer)timer=setTimeout(()=>{timer=0;drain();},5000-(Date.now()-lastWrite));
  return !pending||!!quiet;
 }
 async function started(){
  if(!sdk||ready)return;
  ready=true;
  const images=['goat','hero'].map(id=>document.getElementById(id)).filter(x=>x instanceof HTMLImageElement);
  await Promise.race([Promise.all(images.map(x=>x.decode?.().catch(()=>{}))),new Promise(resolve=>setTimeout(resolve,2400))]);
  try {sdk.gameStarted();}catch {}
 }
 const rewardSupported=()=>!!sdk&&ready&&!conflict&&sdk.ads?.rewarded?.isSupported===true;
 async function within(promise,ms){
  let t;
  try{return await Promise.race([promise,new Promise(resolve=>{t=setTimeout(()=>resolve(null),ms);})]);}
  finally{clearTimeout(t);}
 }
 async function viewReward(){
  if(!rewardSupported())return 'unavailable';
  const ad=sdk.ads.rewarded;
  try {
   if(await within(ad.canShow(),3500)!==true||document.hidden||conflict)return 'unavailable';
   const result=await within(ad.show(),75000);
   if(result?.rendered!==true)return 'unavailable';
   return result.reward===true?'earned':'closed';
  }catch{return 'unavailable';}
 }
 return {start,load,save,started,active:()=>!!sdk,canWrite:()=>!conflict,rewardSupported,viewReward};
})();
