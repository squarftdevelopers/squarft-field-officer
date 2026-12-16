import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";
import { authAPI, persistAuthUser, profileAPI, restoreAuthToken, restoreAuthUser } from "../services/api";
import { useDispatch } from "react-redux";
import { setLoggedIn, setKycState, setBranch, setAuthChecked } from "../store/slices/authSlice";

const SPLASH_DURATION_MS = 650;

export default function Index() {
    const router = useRouter();
    const dispatch = useDispatch();

    useEffect(() => {
        const checkAuth = async () => {
            const startTime = Date.now();
            let routeTo = "/(auth)/login";

            try {
                const token = await restoreAuthToken();
                if (token) {
                    try {
                        const res = await profileAPI.getProfile();
                        const profile = res?.success ? res.data?.profile : null;
                        if (!profile) throw new Error("Profile response did not contain an officer profile.");

                        const cachedUser = await restoreAuthUser();
                        const user = {
                            ...cachedUser,
                            ...profile,
                            branch_id: profile.branch_id || profile.branch?.id || cachedUser?.branch_id || null,
                            branch_name: profile.branch?.name || profile.branch_name || cachedUser?.branch_name || null,
                        };
                        await persistAuthUser(user);
                        dispatch(setKycState(user.kyc_status || "missing"));
                        dispatch(setLoggedIn(true));

                        if (user.branch_id) {
                            dispatch(setBranch({ id: user.branch_id, name: user.branch_name || '' }));
                            routeTo = "/(tabs)/home";
                        } else {
                            routeTo = "/(auth)/location-permission";
                        }
                    } catch (error) {
                        if ([401, 403].includes(error?.response?.status)) {
                            await authAPI.logout();
                            dispatch(setAuthChecked(true));
                        } else {
                            const cachedUser = await restoreAuthUser();
                            const cachedBranchId = cachedUser?.branch_id || cachedUser?.branch?.id;
                            if (cachedUser?.kyc_status) {
                                dispatch(setKycState(cachedUser.kyc_status));
                            }
                            if (cachedBranchId) {
                                dispatch(setBranch({
                                    id: cachedBranchId,
                                    name: cachedUser.branch_name || cachedUser.branch?.name || '',
                                }));
                            }
                            dispatch(setLoggedIn(true));
                            routeTo = cachedBranchId ? "/(tabs)/home" : "/(auth)/location-permission";
                            console.warn("Restoring saved session while profile service is unavailable:", error.message);
                        }
                    }
                } else {
                    dispatch(setAuthChecked(true));
                }
            } catch (err) {
                console.error("Auth check failed:", err);
                dispatch(setAuthChecked(true));
            }

            const elapsed = Date.now() - startTime;
            const remaining = Math.max(0, SPLASH_DURATION_MS - elapsed);

            setTimeout(() => {
                router.replace(routeTo);
            }, remaining);
        };

        checkAuth();
    }, [dispatch, router]);

    return (
        <View style={styles.container}>
            <StatusBar hidden />
            <View style={styles.loadingContent}>
                <ActivityIndicator size="large" color="#FFFFFF" />
                <Text style={styles.loadingText}>Checking your account...</Text>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: "#4848ff",
    },
    loadingContent: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
    },
    loadingText: {
        marginTop: 14,
        color: "#FFFFFF",
        fontSize: 14,
    },
});
