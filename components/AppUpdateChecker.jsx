import Constants from "expo-constants";
import { useEffect, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    Linking,
    Modal,
    Platform,
    Pressable,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { checkAppVersion } from "../services/appVersionApi";

const ANDROID_MARKET_URL = "market://details?id=com.squarft.fieldofficer";

export default function AppUpdateChecker({ enabled }) {
    const [update, setUpdate] = useState(null);
    const [visible, setVisible] = useState(false);
    const [openingStore, setOpeningStore] = useState(false);

    useEffect(() => {
        if (!enabled || !["android", "ios"].includes(Platform.OS)) return undefined;

        let isMounted = true;
        const currentVersion = Constants.expoConfig?.version;
        if (!currentVersion) {
            console.error("App update check skipped: the installed app version is unavailable");
            return undefined;
        }

        checkAppVersion({ platform: Platform.OS, currentVersion })
            .then((result) => {
                if (!isMounted || !result.updateAvailable) return;
                if (!result.storeUrl) {
                    console.error("App update is available, but this platform's store URL is not configured");
                    return;
                }
                setUpdate(result);
                setVisible(true);
            })
            .catch((error) => {
                if (isMounted) console.error("App update check failed:", error);
            });

        return () => {
            isMounted = false;
        };
    }, [enabled]);

    const openStore = async () => {
        if (!update?.storeUrl || openingStore) return;
        setOpeningStore(true);

        try {
            if (Platform.OS === "android") {
                try {
                    await Linking.openURL(ANDROID_MARKET_URL);
                    return;
                } catch {
                    await Linking.openURL(update.storeUrl);
                    return;
                }
            }
            await Linking.openURL(update.storeUrl);
        } catch (error) {
            console.error("Unable to open the app store:", error);
            Alert.alert("Unable to open store", "Please try updating SquarFT from your app store.");
        } finally {
            setOpeningStore(false);
        }
    };

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            statusBarTranslucent
            onRequestClose={() => setVisible(false)}
        >
            <View style={styles.overlay}>
                <View style={styles.card}>
                    <Text style={styles.title}>Update available</Text>
                    <Text style={styles.description}>
                        A newer version of SquarFT is ready. Update now for the latest improvements.
                    </Text>
                    {!!update?.latestVersion && (
                        <Text style={styles.version}>Version {update.latestVersion}</Text>
                    )}
                    <Pressable
                        accessibilityRole="button"
                        onPress={openStore}
                        disabled={openingStore}
                        style={styles.updateButton}
                    >
                        {openingStore
                            ? <ActivityIndicator size="small" color="#FFFFFF" />
                            : <Text style={styles.updateButtonText}>Update Now</Text>}
                    </Pressable>
                    <Pressable
                        accessibilityRole="button"
                        onPress={() => setVisible(false)}
                        style={styles.laterButton}
                    >
                        <Text style={styles.laterButtonText}>Maybe Later</Text>
                    </Pressable>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 24,
        backgroundColor: "rgba(0, 0, 0, 0.55)",
    },
    card: {
        width: "100%",
        maxWidth: 380,
        paddingHorizontal: 24,
        paddingTop: 24,
        paddingBottom: 20,
        borderRadius: 24,
        backgroundColor: "#FFFFFF",
    },
    title: {
        color: "#171923",
        fontSize: 20,
        fontWeight: "800",
        textAlign: "center",
    },
    description: {
        marginTop: 8,
        color: "#6B7280",
        fontSize: 14,
        lineHeight: 20,
        textAlign: "center",
    },
    version: {
        marginTop: 8,
        color: "#4A43EC",
        fontSize: 12,
        fontWeight: "600",
        textAlign: "center",
    },
    updateButton: {
        minHeight: 48,
        alignItems: "center",
        justifyContent: "center",
        marginTop: 24,
        paddingHorizontal: 16,
        borderRadius: 12,
        backgroundColor: "#4A43EC",
    },
    updateButtonText: {
        color: "#FFFFFF",
        fontSize: 14,
        fontWeight: "700",
    },
    laterButton: {
        minHeight: 44,
        alignItems: "center",
        justifyContent: "center",
        marginTop: 8,
        paddingHorizontal: 16,
        borderRadius: 12,
    },
    laterButtonText: {
        color: "#697083",
        fontSize: 14,
        fontWeight: "700",
    },
});
