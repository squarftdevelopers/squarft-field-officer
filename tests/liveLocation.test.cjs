const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
function harness() {
 const storage=new Map([['authToken','test-token']]), calls=[];let watch,backgroundTask,clock=Date.now(),offline=false;
 const AsyncStorage={getItem:async k=>storage.get(k)||null,setItem:async(k,v)=>storage.set(k,v),removeItem:async k=>storage.delete(k),multiRemove:async keys=>keys.forEach(k=>storage.delete(k))};
 const Location={Accuracy:{High:4,Balanced:3},requestForegroundPermissionsAsync:async()=>({granted:true}),requestBackgroundPermissionsAsync:async()=>({granted:false}),getBackgroundPermissionsAsync:async()=>({granted:false}),getForegroundPermissionsAsync:async()=>({granted:true}),hasServicesEnabledAsync:async()=>true,hasStartedLocationUpdatesAsync:async()=>false,watchPositionAsync:async(options,fn)=>{watch=fn;return{remove(){}};},getCurrentPositionAsync:()=>new Promise(()=>{})};
 const api={post:async()=>({data:{data:{session_id:'11111111-1111-4111-8111-111111111111'}}}),delete:async()=>{},put:async(url,data)=>{calls.push({...data});if(offline) throw new Error('offline');}};
 const source=fs.readFileSync(require('node:path').join(__dirname,'../services/liveLocation.js'),'utf8').replace(/^import .*;\n/gm,'').replace(/export /g,'');
 const context={Location,TaskManager:{defineTask:(name,fn)=>backgroundTask=fn,isAvailableAsync:async()=>false},AsyncStorage,AppState:{currentState:'active',addEventListener(){}},Platform:{OS:'android'},api,Date:class extends Date{static now(){return clock;}},setInterval(){},console};
 vm.runInNewContext(source+'\nglobalThis.subject={startTracking,stopTracking,trackingState,subscribeNavigation};',context);
 return{...context.subject,storage,calls,advance:ms=>clock+=ms,offline:v=>offline=v,fix:async(latitude=22.7)=>watch({coords:{latitude,longitude:75.8,accuracy:20},timestamp:clock}),backgroundTask:()=>backgroundTask};
}
test('moving and stationary throttles, explicit off duty stops publishing',async()=>{
 const h=harness();await h.startTracking();assert.equal(h.trackingState().enabled,true);
 await h.fix();assert.equal(h.calls.length,1);
 h.advance(5000);await h.fix(22.701);assert.equal(h.calls.length,1);
 h.advance(15000);await h.fix(22.701);assert.equal(h.calls.length,2);
 h.advance(20000);await h.fix(22.701);assert.equal(h.calls.length,2);
 h.advance(100000);await h.fix(22.701);assert.equal(h.calls.length,3);
 await h.stopTracking();await h.fix(22.702);assert.equal(h.calls.length,3);assert.equal(h.storage.has('fieldTrackingSession'),false);
});
test('offline queue replaces older fixes and uploads latest after backoff',async()=>{
 const h=harness();await h.startTracking();h.offline(true);await h.fix();
 h.advance(5000);await h.fix(22.702);assert.equal(h.calls.length,1);
 assert.equal(JSON.parse(h.storage.get('fieldTrackingLatestFix')).latitude,22.702);
 h.offline(false);h.advance(15000);await h.fix(22.703);
 assert.equal(h.calls.at(-1).latitude,22.703);assert.equal(h.storage.has('fieldTrackingLatestFix'),false);
});
test('navigation receives shared fixes without sharing off duty',async()=>{
 const h=harness();const positions=[];const subscription=await h.subscribeNavigation(fix=>positions.push(fix));
 await h.fix();assert.equal(positions.length,1);assert.equal(h.calls.length,0);subscription.remove();
});
