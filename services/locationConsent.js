import { Alert, Platform } from 'react-native';
import * as Location from 'expo-location';

const foregroundUse = 'SquarFT Field Officer uses your location to find your branch and nearby projects, provide navigation, and tag project sites and photos.';
const dutyUse = 'While you are on duty, SquarFT Field Officer collects your precise location and shares it with your administrator to coordinate field work, including in the background when the app is minimized or not in use.\n\nStop sharing anytime in Tasks by switching to Off duty. Sharing ends automatically after 12 hours.';

function confirmLocationUse(onDuty) {
    const title = onDuty ? 'Go on duty and share location?' : 'Location access and background sharing';
    const message = onDuty
        ? dutyUse
        : foregroundUse + '\n\n' + dutyUse + '\n\nOnly Go on duty in Tasks starts live sharing.';
    if (Platform.OS === 'web') return Promise.resolve(window.confirm(title + '\n\n' + message));

    return new Promise(resolve => {
        Alert.alert(title, message, [
            { text: 'Decline', style: 'cancel', onPress: () => resolve(false) },
            { text: onDuty ? 'Go on duty' : 'Agree and continue', onPress: () => resolve(true) },
        ], { cancelable: true, onDismiss: () => resolve(false) });
    });
}

// A null result means the officer declined the explanation before any OS prompt.
export async function requestLocationAccess({ onDuty = false } = {}) {
    const current = await Location.getForegroundPermissionsAsync();
    if (!onDuty && current.granted) return current;
    if (!await confirmLocationUse(onDuty)) return null;
    return current.granted ? current : Location.requestForegroundPermissionsAsync();
}
