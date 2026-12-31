import SessionRestore from "../components/SessionRestore";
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
import * as Updates from "expo-updates";
import AppLoadingScreen from "../components/AppLoadingScreen";
import { KycAccessGate } from "../components/KycAccessGate";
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

SplashScreen.preventAutoHideAsync().catch(console.warn);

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
    const canCheckForUpdates = !__DEV__
        && ["android", "ios"].includes(Platform.OS)
        && Updates.isEnabled;
    const [otaCheckFinished, setOtaCheckFinished] = useState(!canCheckForUpdates);
    const [otaUpdateStatus, setOtaUpdateStatus] = useState(canCheckForUpdates ? "checking" : null);
    const [fontLoadTimedOut, setFontLoadTimedOut] = useState(false);
    const [fontsLoaded, fontError] = useFonts({
        Lato_400Regular,
        Lato_700Bold,
        Lato_300Light,
        Lato_900Black,
    });

    useEffect(() => {
        restoreAuthToken().then((token) => {
            if (token) {
                registerForPushNotificationsAsync(token);
            }
        });
    }, []);

    useEffect(() => {
        if (!canCheckForUpdates) return undefined;

        let isMounted = true;
        const checkAndApplyUpdate = async () => {
            try {
                const update = await Updates.checkForUpdateAsync();
                if (!isMounted) return;
                if (!update.isAvailable) {
                    setOtaUpdateStatus(null);
                    setOtaCheckFinished(true);
                    return;
                }

                setOtaUpdateStatus("downloading");
                const result = await Updates.fetchUpdateAsync();
                if (!isMounted) return;
                if (!result.isNew && !result.isRollBackToEmbedded) {
                    setOtaUpdateStatus(null);
                    setOtaCheckFinished(true);
                    return;
                }

                setOtaUpdateStatus("applying");
                await Updates.reloadAsync();
                if (isMounted) {
                    setOtaUpdateStatus(null);
                    setOtaCheckFinished(true);
                }
            } catch (error) {
                console.warn("OTA update check/apply failed; continuing with the installed update:", error);
                if (isMounted) {
                    setOtaUpdateStatus(null);
                    setOtaCheckFinished(true);
                }
            }
        };

        void checkAndApplyUpdate();
        return () => {
            isMounted = false;
        };
    }, [canCheckForUpdates]);

    useEffect(() => {
        if (fontsLoaded || fontError) return undefined;

        const timeout = setTimeout(() => {
            setFontLoadTimedOut(true);
        }, 3000);

        return () => clearTimeout(timeout);
    }, [fontsLoaded, fontError]);

    useEffect(() => {
        SplashScreen.hideAsync().catch((error) => {
            console.warn("SplashScreen.hideAsync error:", error);
        });
    }, []);

    if ((!fontsLoaded && !fontError && !fontLoadTimedOut) || !otaCheckFinished) {
        return <AppLoadingScreen updateStatus={otaUpdateStatus} />;
    }

    return (
        <GestureHandlerRootView style={{ flex: 1 }}>
            <Provider store={store}>
                <SafeAreaProvider>
                    <StatusBar style="dark" />
                    <BottomSheetModalProvider>
                        <SessionRestore />
                        <AndroidExitGuard />
                        <NotificationBadgeSync />
                        <NotificationTapHandler />
                        <LocationTrackingSync />
                        <KycAccessGate>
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
                        </KycAccessGate>
                    </BottomSheetModalProvider>
                </SafeAreaProvider>
            </Provider>
        </GestureHandlerRootView>
    );
}
