import { useNotificationResponse } from "../services/useNotificationResponse";
import { restoreTracking, stopTracking } from '../services/liveLocation';
import { Stack, usePathname, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import * as Notifications from "expo-notifications";
import { useEffect, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { Provider, useDispatch, useSelector } from 'react-redux';
import { Alert, AppState, BackHandler, Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import "../global.css";
import { store } from '../store/store';
import AnimatedSplashScreen from '../components/AnimatedSplashScreen';
import AppUpdateChecker from "../components/AppUpdateChecker";
import {
    useFonts,
    Lato_400Regular,
    Lato_700Bold,
    Lato_300Light,
    Lato_900Black,
} from "@expo-google-fonts/lato";

import { restoreAuthToken } from "../services/api";
import { registerForPushNotificationsAsync } from "../services/pushNotifications";
import { resolveNotificationRoute } from "../services/notificationNavigation";
import { notificationApi, mapNotificationResponse } from "../services/notificationApi";
import { setNotifications } from "../store/slices/notificationSlice";

SplashScreen.preventAutoHideAsync();

function AndroidExitGuard() {
    const router = useRouter();
    const pathname = usePathname();

    useEffect(() => {
        if (Platform.OS !== "android") return undefined;

        const onBackPress = () => {
            if (router.canGoBack()) {
                return false;
            }

            Alert.alert("Exit app", "Are you sure you want to exit the app?", [
                { text: "Cancel", style: "cancel" },
                { text: "Exit", style: "destructive", onPress: () => BackHandler.exitApp() },
            ]);
            return true;
        };

        const subscription = BackHandler.addEventListener("hardwareBackPress", onBackPress);
        return () => subscription.remove();
    }, [pathname, router]);

    return null;
}

function LocationTrackingSync() {
    const loggedIn = useSelector(state => state.auth.isLoggedIn);
    const checked = useSelector(state => state.auth.authChecked);
    useEffect(() => {
        if (!checked) return;
        (loggedIn ? restoreTracking() : stopTracking()).catch(error => console.warn('Location tracking:',error.message));
    }, [loggedIn,checked]);
    return null;
}

function NotificationTapHandler() {
    const router = useRouter();
    useNotificationResponse((response) => {
        const data = response.notification.request.content.data || {};
        router.push(resolveNotificationRoute(data.route || data.deepLink) || '/(screens)/notifications');
    });
    return null;
}

function NotificationBadgeSync() {
    const dispatch = useDispatch();
    const isLoggedIn = useSelector((state) => state.auth.isLoggedIn);

    useEffect(() => {
        if (!isLoggedIn) return undefined;
        let active = true;
        const sync = () => notificationApi.list(null, 1, 100)
            .then((response) => active && dispatch(setNotifications(mapNotificationResponse(response))))
            .catch((error) => console.warn("Notification badge sync failed:", error.message));

        sync();
        const received = Notifications.addNotificationReceivedListener(sync);
        const appState = AppState.addEventListener("change", (state) => {
            if (state === "active") sync();
        });
        return () => {
            active = false;
            received.remove();
            appState.remove();
        };
    }, [dispatch, isLoggedIn]);

    return null;
}

export default function AuthLayout() {
    const [showAnimatedSplash, setShowAnimatedSplash] = useState(true);
    const [fontsLoaded, fontError] = useFonts({
        Lato_400Regular,
        Lato_700Bold,
        Lato_300Light,
        Lato_900Black,
    });

    useEffect(() => {
        if (!fontsLoaded && !fontError) return undefined;
        const timer = setTimeout(() => SplashScreen.hideAsync(), 180);
        return () => clearTimeout(timer);
    }, [fontsLoaded, fontError]);

    useEffect(() => {
        restoreAuthToken().then((token) => {
            if (token) {
                registerForPushNotificationsAsync(token);
            }
        });
    }, []);

    if (!fontsLoaded && !fontError) return null;

    return (
        <GestureHandlerRootView style={{ flex: 1 }}>
            <Provider store={store}>
                <SafeAreaProvider>
                    <StatusBar style="dark" />
                    <BottomSheetModalProvider>
                        <AndroidExitGuard />
                        <NotificationBadgeSync />
                        <NotificationTapHandler />
                        <LocationTrackingSync />
                        <Stack>
                            <Stack.Screen name="index" options={{ headerShown: false }} />
                            {/* Onboarding */}
                            <Stack.Screen name="(auth)" options={{ headerShown: false, animation: "none" }} />
                            {/* Main */}
                            <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: "none" }} />
                            <Stack.Screen name="(screens)" options={{ headerShown: false, animation: "none" }} />
                            <Stack.Screen name="projects/[id]" options={{ headerShown: false }} />
                            <Stack.Screen name="projects/navigate" options={{ headerShown: false }} />
                            <Stack.Screen name="new-acquisition" options={{ headerShown: false }} />
                        </Stack>
                        <AppUpdateChecker enabled={!showAnimatedSplash} />
                        {showAnimatedSplash && (
                            <AnimatedSplashScreen onFinish={() => setShowAnimatedSplash(false)} />
                        )}
                    </BottomSheetModalProvider>
                </SafeAreaProvider>
            </Provider>
        </GestureHandlerRootView>
    );
}
