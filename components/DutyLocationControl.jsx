import { useEffect, useState } from 'react';
import { View, Text, Switch, Alert } from 'react-native';
import { trackingState, onTrackingState, startTracking, stopTracking } from '../services/liveLocation';
export default function DutyLocationControl() {
    const [state,setState]=useState(trackingState),[busy,setBusy]=useState(false);
    useEffect(()=>onTrackingState(setState),[]);
    async function change(enabled) {
        setBusy(true);
        try {
            if (enabled) {
                const result=await startTracking();
                if (!result.background) Alert.alert('Foreground sharing only','Allow background location in Settings to share while the app is minimised.');
            } else await stopTracking();
        } catch(e) { Alert.alert('Location sharing',e.message || 'Unable to start location sharing.'); }
        finally {setBusy(false);}
    }
    return <View className="mx-4 mt-4 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 flex-row items-center justify-between">
        <View style={{flex:1,paddingRight:12}}><Text className="text-[13px] font-lato-bold text-slate-800">{state.enabled?'On duty · sharing location':'Off duty'}</Text>
        <Text className="text-[11px] text-slate-500 mt-1">{state.error || (state.enabled?(state.background?'Live location shared with admin. Ends after 12 hours.':'Shared while the app is open.'):'Turn on when starting field work.')}</Text></View>
        <Switch value={state.enabled} disabled={busy} trackColor={{true:'#4A43EC'}} onValueChange={value=>value?Alert.alert('Go on duty?','Share your location with your admin during field work, including when this app is minimised. You can stop anytime here. Allow background location when prompted.',[{text:'Cancel',style:'cancel'},{text:'Go on duty',onPress:()=>change(true)}]):change(false)} />
    </View>;
}
