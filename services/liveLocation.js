import { requestLocationAccess } from './locationConsent';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';
import api from './api';

const TASK = 'squarft-field-location-v1';
const KEY = 'fieldTrackingSession';
const QUEUE = 'fieldTrackingLatestFix';
const listeners = new Set();
let session = null, watcher = null, background = false, busy = false, retryAt = 0, failures = 0;
let lastSent = null, state = { enabled: false, background: false, error: null }, chain = Promise.resolve();
const stateListeners = new Set();
const report = patch => { state = { ...state, ...patch }; stateListeners.forEach(fn => fn(state)); };
export const trackingState = () => state;
export const onTrackingState = fn => { stateListeners.add(fn); fn(state); return () => stateListeners.delete(fn); };
const serial = fn => { chain = chain.catch(() => {}).then(fn); return chain; };
const distance = (a,b) => {
    const rad = Math.PI / 180;
    const x = (a.latitude-b.latitude)*rad, y=(a.longitude-b.longitude)*rad;
    const h = Math.sin(x/2)**2 + Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin(y/2)**2;
    return 12742000 * Math.asin(Math.min(1,Math.sqrt(h)));
};
async function flush() {
    if (busy || Date.now() < retryAt || !session) return;
    busy = true;
    try {
        const queued = JSON.parse(await AsyncStorage.getItem(QUEUE) || 'null');
        if (!queued || queued.session_id !== session.session_id) return;
        if (Date.now()-Date.parse(queued.captured_at)>300000) { await AsyncStorage.removeItem(QUEUE); return; }
        await api.put('/api/v1/field-officer/location', queued, { timeout: 12000 });
        lastSent = { ...queued, sentAt: Date.now() };
        if (await AsyncStorage.getItem(QUEUE) === JSON.stringify(queued)) await AsyncStorage.removeItem(QUEUE);
        failures=0; retryAt=0; report({ error:null });
    } catch (e) {
        if ([401,403,409].includes(e.response?.status)) {
            session=null; await AsyncStorage.multiRemove([KEY,QUEUE]);
            report({enabled:false,background:false,error:'Session ended. Sign in and turn On duty on again.'});
            serial(configure).catch(()=>{}); return;
        }
        failures++; retryAt=Date.now()+Math.min(120000,20000*2**Math.min(failures-1,3));
        report({ error: 'Waiting for connection. Latest location will retry.' });
    } finally { busy=false; }
}
async function receive(fix) {
    listeners.forEach(fn => fn(fix));
    if (!session) return;
    if (Date.now()>session.expiresAt) { await stopTracking(); return; }
    const { latitude, longitude, accuracy } = fix.coords;
    if (![latitude,longitude,accuracy].every(Number.isFinite) || accuracy<0 || accuracy>150 || Date.now()-fix.timestamp>300000) return;
    const elapsed = lastSent ? Date.now()-lastSent.sentAt : Infinity;
    if (elapsed < 20000 || (lastSent && elapsed < 120000 && distance(lastSent,fix.coords)<30)) return;
    await AsyncStorage.setItem(QUEUE,JSON.stringify({ session_id:session.session_id, latitude,longitude,accuracy,captured_at:new Date(fix.timestamp).toISOString() }));
    await flush();
}
TaskManager.defineTask(TASK, async ({ data, error }) => {
    if (error) { report({error:'Location unavailable. Check device location settings.'}); return; }
    if (!session) session = JSON.parse(await AsyncStorage.getItem(KEY) || 'null');
    const token = await AsyncStorage.getItem('authToken');
    if (!session || session.token !== token || Date.now()>session.expiresAt) { await stopTracking(); return; }
    const fixes = data?.locations || [];
    if (fixes.length) await receive(fixes.reduce((a,b)=>a.timestamp>b.timestamp?a:b));
});
async function configure() {
    watcher?.remove(); watcher=null;
    const running = await Location.hasStartedLocationUpdatesAsync(TASK).catch(()=>false);
    if (running) await Location.stopLocationUpdatesAsync(TASK);
    background = false;
    if (session && (await Location.getBackgroundPermissionsAsync()).granted && await TaskManager.isAvailableAsync()) {
        try { await Location.startLocationUpdatesAsync(TASK, {
            accuracy: listeners.size ? Location.Accuracy.High : Location.Accuracy.Balanced,
            timeInterval: listeners.size ? 5000 : 20000, distanceInterval: listeners.size ? 15 : 0,
            deferredUpdatesInterval:listeners.size?5000:20000, pausesUpdatesAutomatically:false, showsBackgroundLocationIndicator:true,
            foregroundService:{ notificationTitle:'On duty · location sharing',notificationBody:'Your location is shared with your admin. Turn off On duty in Tasks to stop.',killServiceOnDestroy:true }
        });
        background = true;
        } catch { report({error:'Background sharing unavailable. Location is shared while the app is open.'}); }
    }
    if (!background && (session || listeners.size) && AppState.currentState==='active') {
        watcher = await Location.watchPositionAsync({ accuracy:listeners.size?Location.Accuracy.High:Location.Accuracy.Balanced, timeInterval:listeners.size?5000:20000,distanceInterval:listeners.size?15:0 }, fix=>receive(fix).catch(()=>{}));
    }
    report({enabled:!!session,background});
}
export async function startTracking() {
    if (session) return state;
    if (Platform.OS==='web') throw new Error('Live duty tracking is available in the mobile app.');
    const permission=await requestLocationAccess({ onDuty: true });
    if (!permission) return null;
    if (!permission.granted) throw new Error('Allow location access to go on duty.');
    if (!await Location.hasServicesEnabledAsync()) throw new Error('Turn on device location services first.');
    // Invoked only after the officer explicitly accepts the on-duty explanation.
    await Location.requestBackgroundPermissionsAsync();
    const token=await AsyncStorage.getItem('authToken');
    if (!token) throw new Error('Please sign in again.');
    const response=await api.post('/api/v1/field-officer/location/session',{}, {timeout:12000});
    if (token!==await AsyncStorage.getItem('authToken')) throw new Error('Your sign-in changed. Please try again.');
    session={ ...response.data.data, token, expiresAt:Date.now()+12*60*60*1000 };
    await AsyncStorage.setItem(KEY,JSON.stringify(session));
    lastSent=null; retryAt=0;
    try { await serial(configure); }
    catch(error) { await stopTracking(); throw error; }
    Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced}).then(receive).catch(()=>report({error:'Waiting for GPS. Check location settings.'}));
    return state;
}
export async function stopTracking() {
    const previous=session || JSON.parse(await AsyncStorage.getItem(KEY)||'null');
    session=null;
    await AsyncStorage.multiRemove([KEY,QUEUE]);
    report({enabled:false,background:false,error:null});
    await serial(configure);
    // Persist an off-duty marker for retry when offline. Session id is invalidated by the server on stop.
    if (!previous) return;
    await AsyncStorage.setItem('fieldTrackingStopPending',JSON.stringify(previous));
    await retryStop();
}
async function retryStop() {
    const pending=JSON.parse(await AsyncStorage.getItem('fieldTrackingStopPending')||'null');
    if (!pending) return;
    if (pending.token!==await AsyncStorage.getItem('authToken')) {await AsyncStorage.removeItem('fieldTrackingStopPending');return;}
    try {
        await api.delete('/api/v1/field-officer/location/session',{timeout:12000,data:{session_id:pending.session_id}});
        await AsyncStorage.removeItem('fieldTrackingStopPending');
    } catch(error) {
        if ([401,403].includes(error.response?.status)) await AsyncStorage.removeItem('fieldTrackingStopPending');
    }
}
export async function restoreTracking() {
    await retryStop();
    const saved=JSON.parse(await AsyncStorage.getItem(KEY)||'null');
    const token=await AsyncStorage.getItem('authToken');
    if (!saved) return;
    if (saved.token!==token || saved.expiresAt<Date.now()) { await stopTracking(); return; }
    if (!(await Location.getForegroundPermissionsAsync()).granted) { await stopTracking(); return; }
    session=saved; await serial(configure); await flush();
}
export async function subscribeNavigation(fn) {
    listeners.add(fn); await serial(configure);
    return {remove:()=>{ listeners.delete(fn); serial(configure).catch(()=>{}); }};
}
AppState.addEventListener('change', next => { if (next==='active') restoreTracking().catch(()=>{}); else if (!background) {watcher?.remove();watcher=null;} });
setInterval(()=>{ if (!session && AppState.currentState==='active') retryStop().catch(()=>{}); if (AppState.currentState==='active' && session) { if (Date.now()>session.expiresAt) stopTracking().catch(()=>{}); else flush(); } },20000);
