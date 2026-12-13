const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
function harness({ granted = true, action = 'accept' } = {}) {
 const events=[];
 const Alert={alert(title,message,buttons,options){
  events.push('disclosure');
  assert.match(message,/background/);
  assert.match(message,/administrator/);
  assert.match(message,/Tasks/);
  if(action==='dismiss') options.onDismiss();
  else buttons[action==='accept'?1:0].onPress();
 }};
 const storage=new Map([['authToken','test-token']]), calls=[];let watch,backgroundTask,clock=Date.now(),offline=false;
 const AsyncStorage={getItem:async k=>storage.get(k)||null,setItem:async(k,v)=>storage.set(k,v),removeItem:async k=>storage.delete(k),multiRemove:async keys=>keys.forEach(k=>storage.delete(k))};
 const Location={Accuracy:{High:4,Balanced:3},requestForegroundPermissionsAsync:async()=>({granted:true}),requestBackgroundPermissionsAsync:async()=>({granted:false}),getBackgroundPermissionsAsync:async()=>({granted:false}),getForegroundPermissionsAsync:async()=>({granted:true}),hasServicesEnabledAsync:async()=>true,hasStartedLocationUpdatesAsync:async()=>false,watchPositionAsync:async(options,fn)=>{watch=fn;return{remove(){}};},getCurrentPositionAsync:()=>new Promise(()=>{})};
 const api={post:async()=>({data:{data:{session_id:'11111111-1111-4111-8111-111111111111'}}}),delete:async()=>{},put:async(url,data)=>{calls.push({...data});if(offline) throw new Error('offline');}};
 const source=fs.readFileSync(require('node:path').join(__dirname,'../services/liveLocation.js'),'utf8').replace(/^import .*;\n/gm,'').replace(/export /g,'');
 Location.getForegroundPermissionsAsync=async()=>({granted});
 Location.requestForegroundPermissionsAsync=async()=>{events.push('foreground');return {granted:true};};
 Location.requestBackgroundPermissionsAsync=async()=>{events.push('background');return {granted:false};};
 const consent=fs.readFileSync(require('node:path').join(__dirname,'../services/locationConsent.js'),'utf8').replace(/^import .*;\n/gm,'').replace(/export /g,'');
 const context={Alert,Location,TaskManager:{defineTask:(name,fn)=>backgroundTask=fn,isAvailableAsync:async()=>false},AsyncStorage,AppState:{currentState:'active',addEventListener(){}},Platform:{OS:'android'},api,Date:class extends Date{static now(){return clock;}},setInterval(){},console};
 vm.runInNewContext(consent+'\n'+source+'\nglobalThis.subject={requestLocationAccess,startTracking,stopTracking,trackingState,subscribeNavigation};',context);
 return{...context.subject,events,storage,calls,advance:ms=>clock+=ms,offline:v=>offline=v,fix:async(latitude=22.7)=>watch({coords:{latitude,longitude:75.8,accuracy:20},timestamp:clock}),backgroundTask:()=>backgroundTask};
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
test('first foreground request shows disclosure and does not start duty',async()=>{
 const h=harness({granted:false});
 await h.requestLocationAccess();
 assert.deepEqual(h.events,['disclosure','foreground']);
 assert.equal(h.trackingState().enabled,false);
});
test('decline and dismissal prevent permission requests and tracking',async()=>{
 for(const action of ['decline','dismiss']){
  const h=harness({granted:false,action});
  assert.equal(await h.requestLocationAccess(),null);
  assert.equal(await h.startTracking(),null);
  assert.deepEqual(h.events,['disclosure','disclosure']);
  assert.equal(h.trackingState().enabled,false);
  assert.equal(h.storage.has('fieldTrackingSession'),false);
 }
});
test('duty requires explicit consent even with foreground access',async()=>{
 const h=harness({action:'decline'});
 await h.requestLocationAccess();
 assert.deepEqual(h.events,[]);
 assert.equal(await h.startTracking(),null);
 assert.deepEqual(h.events,['disclosure']);
});
test('first duty activation explains sharing before both permission prompts',async()=>{
 const h=harness({granted:false});
 const state=await h.startTracking();
 assert.deepEqual(h.events,['disclosure','foreground','background']);
 assert.equal(state.background,false);
});
