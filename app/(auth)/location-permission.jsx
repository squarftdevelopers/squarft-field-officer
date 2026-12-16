import { requestLocationAccess } from '../../services/locationConsent';
import React, { useState, useEffect, useCallback } from "react";
import {
    View,
    Text,
    TouchableOpacity,
    ActivityIndicator,
    Alert,
    Linking,
    Platform,
    ScrollView,
    Image,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { router } from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Location from "expo-location";
import Animated, {
    FadeIn,
    FadeInDown,
    FadeInUp,
} from "react-native-reanimated";

import {
    detectAndAssignBranchThunk,
    assignBranchThunk,
    logout,
    setBranch,
    setLocation,
    setKycState,
} from "../../store/slices/authSlice";
import { persistAuthUser, profileAPI, restoreAuthUser, setAuthToken } from "../../services/api";

const locationIllustration = require("../../assets/images/location.jpg");
const searchingIllustration = require("../../assets/images/searching.jpg");
const comingSoonIllustration = require("../../assets/images/coming-soon.jpg");

export default function LocationPermissionScreen() {
    const dispatch = useDispatch();
    const branchId = useSelector((state) => state.auth.branchId);

    // States: 'prompt' | 'detecting' | 'select_branch' | 'coming_soon' | 'gps_unavailable'
    const [viewState, setViewState] = useState("prompt");
    const [detectingStatus, setDetectingStatus] = useState("Acquiring GPS coordinates...");
    const [nearbyBranches, setNearbyBranches] = useState([]);
    const [selectedBranchId, setSelectedBranchId] = useState(null);
    const [detectedCity, setDetectedCity] = useState(null);
    const [detectedAddress, setDetectedAddress] = useState(null);
    const [isAssigning, setIsAssigning] = useState(false);
    const [checkingExistingBranch, setCheckingExistingBranch] = useState(true);

    useEffect(() => {
        if (branchId) router.replace("/(tabs)/home");
    }, [branchId]);

    useEffect(() => {
        let active = true;
        if (branchId) {
            setCheckingExistingBranch(false);
            return () => { active = false; };
        }
        profileAPI.getProfile()
            .then((response) => {
                if (!active) return;
                const profile = response?.data?.profile;
                const existingBranchId = profile?.branch_id || profile?.branch?.id;
                if (existingBranchId) {
                    dispatch(setBranch({ id: existingBranchId, name: profile?.branch?.name || '' }));
                    router.replace("/(tabs)/home");
                }
            })
            .catch(() => {})
            .finally(() => { if (active) setCheckingExistingBranch(false); });
        return () => { active = false; };
    }, [branchId, dispatch]);

    /**
     * Sends coordinates to backend to detect matching branches.
     */
    const processCoordinates = useCallback(async (
        latitude,
        longitude,
        clientCityHint = null,
        clientStateHint = null,
        clientAddressHint = null
    ) => {
        setViewState("detecting");
        setDetectingStatus("Checking city boundaries...");

        let clientCity = clientCityHint;
        let clientState = clientStateHint;
        let resolvedAddress = clientAddressHint || null;

        if (!clientCity || !resolvedAddress) {
            try {
                const [reverse] = await Location.reverseGeocodeAsync({ latitude, longitude });
                if (reverse) {
                    clientCity = clientCity || reverse.city || reverse.subregion || reverse.district || null;
                    clientState = clientState || reverse.region || null;
                    if (!resolvedAddress) {
                        const parts = [
                            reverse.name,
                            reverse.street,
                            reverse.subregion || reverse.district,
                            reverse.city,
                            reverse.region,
                            reverse.postalCode,
                        ].filter(Boolean);
                        if (parts.length > 0) {
                            resolvedAddress = parts.join(", ");
                        }
                    }
                }
            } catch {
                // Client reverse geocode is an optional hint
            }
        }

        if (resolvedAddress) {
            setDetectedAddress(resolvedAddress);
        }

        setDetectingStatus("Finding nearest SquarFT branches...");
        try {
            const result = await dispatch(
                detectAndAssignBranchThunk({
                    latitude,
                    longitude,
                    clientCity,
                    clientState,
                    locationAddress: resolvedAddress,
                })
            ).unwrap();

            const finalAddress = resolvedAddress || result.formattedAddress || result.detectedCity || clientCity;
            if (finalAddress) {
                setDetectedAddress(finalAddress);
            }

            const branchList = result.branches && result.branches.length
                ? result.branches
                : (result.branch ? [result.branch] : []);

            if (result.available && branchList.length > 0) {
                setNearbyBranches(branchList);
                setSelectedBranchId(branchList[0].id);
                setDetectedCity(result.detectedCity || branchList[0].city);
                setViewState("select_branch");
            } else {
                setDetectedCity(result.detectedCity || clientCity || "your city");
                setViewState("coming_soon");
            }
        } catch (backendError) {
            console.error("[LOCATION PERMISSION] Backend assignment error:", backendError);
            setDetectedCity(clientCity || "your city");
            setViewState("coming_soon");
        }
    }, [dispatch]);

    /**
     * Requests location permissions and acquires GPS coordinates with fallback.
     */
    const handleStartDetection = useCallback(async () => {
        setViewState("detecting");
        setDetectingStatus("Requesting location access...");

        try {
            const permission = await requestLocationAccess();
            if (!permission) {
                setViewState("prompt");
                return;
            }
            if (!permission.granted) {
                setViewState("prompt");
                Alert.alert(
                    "Location Permission Required",
                    "Please grant location permission so we can automatically connect your account to your nearest branch.",
                    [
                        { text: "Cancel", style: "cancel" },
                        { text: "Open Settings", onPress: () => Linking.openSettings() },
                    ]
                );
                return;
            }

            // Check if device-level location services (GPS toggle) is enabled
            const servicesEnabled = await Location.hasServicesEnabledAsync();
            if (!servicesEnabled) {
                if (Platform.OS === "android") {
                    try {
                        await Location.enableNetworkProviderAsync();
                    } catch {
                        // User declined enabling GPS
                    }
                }
            }

            // Acquire live GPS coordinates with fallback to last known
            setDetectingStatus("Acquiring GPS coordinates...");
            let locationResult = null;

            try {
                locationResult = await Location.getCurrentPositionAsync({
                    accuracy: Location.Accuracy.Balanced,
                });
            } catch (posError) {
                console.warn("[LOCATION PERMISSION] getCurrentPositionAsync failed, checking last known position:", posError.message);
                try {
                    locationResult = await Location.getLastKnownPositionAsync();
                } catch {
                    locationResult = null;
                }
            }

            if (!locationResult || !locationResult.coords) {
                setViewState("gps_unavailable");
                return;
            }

            const { latitude, longitude } = locationResult.coords;
            await processCoordinates(latitude, longitude);
        } catch (error) {
            console.error("[LOCATION PERMISSION] Detection failed:", error);
            setViewState("gps_unavailable");
        }
    }, [processCoordinates]);

    // Check if permission is already granted on mount
    useEffect(() => {
        if (branchId || checkingExistingBranch) return undefined;
        let isMounted = true;
        (async () => {
            try {
                const { status } = await Location.getForegroundPermissionsAsync();
                const servicesEnabled = await Location.hasServicesEnabledAsync();
                if (status === "granted" && servicesEnabled && isMounted) {
                    handleStartDetection();
                }
            } catch (err) {
                console.warn("[LOCATION PERMISSION] Mount check error:", err.message);
            }
        })();
        return () => {
            isMounted = false;
        };
    }, [branchId, checkingExistingBranch, handleStartDetection]);

    // Confirm the user-selected branch and continue to the dashboard
    const handleConfirmBranch = async () => {
        const chosen = nearbyBranches.find((b) => b.id === selectedBranchId) || nearbyBranches[0];
        if (!chosen) return;

        const effectiveLocation = detectedAddress || detectedCity || chosen.city;

        setIsAssigning(true);
        try {
            await dispatch(
                assignBranchThunk({
                    branchId: chosen.id,
                    branchName: chosen.name,
                    location: effectiveLocation,
                })
            ).unwrap();

            dispatch(setLocation(effectiveLocation));
            try {
                const cachedUser = await restoreAuthUser();
                await persistAuthUser({
                    ...cachedUser,
                    branch_id: chosen.id,
                    branch_name: chosen.name,
                    location: effectiveLocation,
                });
            } catch (cacheError) {
                console.warn("Unable to persist assigned branch:", cacheError.message);
            }
            try {
                const res = await profileAPI.getProfile();
                if (res?.success && res.data?.profile?.kyc_status) {
                    dispatch(setKycState(res.data.profile.kyc_status));
                }
            } catch {
                // ignore
            }
            router.replace("/(tabs)/home");
        } catch (assignError) {
            console.error("[LOCATION PERMISSION] Assign branch error:", assignError);
            Alert.alert("Unable to assign branch", assignError?.message || "Please try again.");
        } finally {
            setIsAssigning(false);
        }
    };

    const handleSignOut = async () => {
        try {
            await setAuthToken(null);
        } catch (error) {
            console.error("Unable to clear saved field officer session:", error.message);
        }
        dispatch(logout());
        router.replace("/(auth)/login");
    };

    const selectedBranch = nearbyBranches.find((b) => b.id === selectedBranchId) || nearbyBranches[0];

    if (checkingExistingBranch) {
        return (
            <SafeAreaView className="flex-1 items-center justify-center bg-[#F8F9FE]">
                <ActivityIndicator size="large" color="#4A43EC" />
                <Text className="mt-3 text-sm font-lato text-gray-500">Checking branch assignment...</Text>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView className="flex-1 bg-[#F8F9FE]" edges={["top", "bottom"]}>
            <StatusBar style="dark" />

            {/* Top Bar */}
            <View className="px-6 py-4 flex-row justify-between items-center">
                <View className="flex-row items-center">
                    <View className="w-8 h-8 rounded-lg bg-[#4A43EC]/10 items-center justify-center mr-2.5">
                        <Ionicons name="location" size={18} color="#4A43EC" />
                    </View>
                    <Text className="text-base font-lato-bold text-gray-900">SquarFT Network</Text>
                </View>
                {viewState !== "detecting" && (
                    <TouchableOpacity onPress={handleSignOut} className="py-1 px-2.5 rounded-lg">
                        <Text className="text-xs font-lato text-gray-500">Sign Out</Text>
                    </TouchableOpacity>
                )}
            </View>

            {/* State 1: Permission Prompt */}
            {viewState === "prompt" && (
                <Animated.View
                    entering={FadeInDown.duration(400)}
                    className="flex-1 px-6"
                >
                    <ScrollView
                        showsVerticalScrollIndicator={false}
                        contentContainerStyle={{ flexGrow: 1, justifyContent: "space-between", paddingVertical: 12 }}
                    >
                        <View className="items-center">
                            {/* Location Illustration */}
                            <View className="w-full max-w-[260px] h-[160px] rounded-3xl overflow-hidden mb-4 items-center justify-center bg-white shadow-sm border border-gray-100">
                                <Image
                                    source={locationIllustration}
                                    style={{ width: "100%", height: "100%" }}
                                    resizeMode="contain"
                                />
                            </View>

                            <Text className="text-2xl font-lato-black text-gray-900 text-center mb-2">
                                Find Your Nearest Branch
                            </Text>
                            <Text className="text-sm font-lato text-gray-500 text-center leading-5 px-4 mb-6">
                                We automatically connect your field officer account to your local SquarFT branch based on your operating city.
                            </Text>

                            {/* Value Props */}
                            <View className="w-full bg-white rounded-2xl p-4 border border-gray-100 shadow-sm space-y-3.5 mb-6">
                                <View className="flex-row items-center py-1">
                                    <View className="w-9 h-9 rounded-xl bg-blue-50 items-center justify-center mr-3">
                                        <Ionicons name="business" size={18} color="#3B82F6" />
                                    </View>
                                    <View className="flex-1">
                                        <Text className="text-sm font-lato-bold text-gray-900">Automatic Branch Link</Text>
                                        <Text className="text-xs font-lato text-gray-500">No manual branch codes or selection needed</Text>
                                    </View>
                                </View>

                                <View className="flex-row items-center py-1">
                                    <View className="w-9 h-9 rounded-xl bg-emerald-50 items-center justify-center mr-3">
                                        <Ionicons name="people" size={18} color="#10B981" />
                                    </View>
                                    <View className="flex-1">
                                        <Text className="text-sm font-lato-bold text-gray-900">Dedicated Field Officers</Text>
                                        <Text className="text-xs font-lato text-gray-500">Instant site visit coordination & customer walkthroughs</Text>
                                    </View>
                                </View>

                                <View className="flex-row items-center py-1">
                                    <View className="w-9 h-9 rounded-xl bg-purple-50 items-center justify-center mr-3">
                                        <Ionicons name="shield-checkmark" size={18} color="#8B5CF6" />
                                    </View>
                                    <View className="flex-1">
                                        <Text className="text-sm font-lato-bold text-gray-900">Local Verified Inventory</Text>
                                        <Text className="text-xs font-lato text-gray-500">Direct access to verified projects and payout terms in your city</Text>
                                    </View>
                                </View>
                            </View>
                        </View>

                        <View className="w-full pt-2">
                            <TouchableOpacity
                                onPress={handleStartDetection}
                                activeOpacity={0.85}
                                className="w-full bg-[#4A43EC] py-4 rounded-xl flex-row items-center justify-center shadow-md shadow-[#4A43EC]/30"
                            >
                                <Ionicons name="locate" size={20} color="white" style={{ marginRight: 8 }} />
                                <Text className="text-white font-lato-bold text-base">Enable Location Access</Text>
                            </TouchableOpacity>
                        </View>
                    </ScrollView>
                </Animated.View>
            )}

            {/* State 2: Radar Scanning Animation */}
            {viewState === "detecting" && (
                <Animated.View
                    entering={FadeIn.duration(400)}
                    className="flex-1 px-6 items-center justify-center"
                >
                    {/* Searching Illustration */}
                    <View className="w-60 h-60 rounded-3xl overflow-hidden mb-6 items-center justify-center bg-white shadow-lg shadow-indigo-100 border border-indigo-50">
                        <Image
                            source={searchingIllustration}
                            style={{ width: "100%", height: "100%" }}
                            resizeMode="contain"
                        />
                    </View>

                    <Text className="text-xl font-lato-black text-gray-900 text-center mb-2">
                        Detecting Nearest Branches
                    </Text>
                    <Text className="text-sm font-lato text-[#4A43EC] font-semibold text-center mb-8">
                        {detectingStatus}
                    </Text>

                    <View className="flex-row items-center gap-2 bg-white px-4 py-2 rounded-full border border-gray-100 shadow-sm">
                        <ActivityIndicator size="small" color="#4A43EC" />
                        <Text className="text-xs font-lato text-gray-500">Querying Google Maps & Branch Network...</Text>
                    </View>
                </Animated.View>
            )}

            {/* State 3: GPS / Location Services Unavailable */}
            {viewState === "gps_unavailable" && (
                <Animated.View
                    entering={FadeInDown.duration(400)}
                    className="flex-1 px-6 justify-between py-6"
                >
                    <View className="items-center mt-6">
                        <View className="w-24 h-24 rounded-full bg-amber-50 items-center justify-center mb-6">
                            <View className="w-16 h-16 rounded-full bg-amber-500 items-center justify-center shadow-lg shadow-amber-500/30">
                                <Ionicons name="location-outline" size={32} color="white" />
                            </View>
                        </View>

                        <Text className="text-2xl font-lato-black text-gray-900 text-center mb-2">
                            Location Services Off
                        </Text>

                        <Text className="text-sm font-lato text-gray-500 text-center leading-5 px-4 mb-6">
                            Your device location (GPS) is turned off or not available. Please turn on Location in your device quick settings and try again.
                        </Text>

                        <View className="w-full bg-white rounded-2xl p-4 border border-gray-100 shadow-sm space-y-2">
                            <View className="flex-row items-start py-1">
                                <Ionicons name="information-circle-outline" size={20} color="#F59E0B" style={{ marginRight: 8, marginTop: 2 }} />
                                <Text className="text-xs font-lato text-gray-600 flex-1 leading-5">
                                    Turn on GPS in your quick settings so we can detect your nearest operational branch.
                                </Text>
                            </View>
                        </View>
                    </View>

                    <View className="w-full space-y-3">
                        <TouchableOpacity
                            onPress={handleStartDetection}
                            activeOpacity={0.85}
                            className="w-full bg-[#4A43EC] py-4 rounded-xl flex-row items-center justify-center shadow-md shadow-[#4A43EC]/30"
                        >
                            <Ionicons name="refresh" size={18} color="white" style={{ marginRight: 8 }} />
                            <Text className="text-white font-lato-bold text-base">Turn On GPS & Retry</Text>
                        </TouchableOpacity>
                    </View>
                </Animated.View>
            )}

            {/* State 4: Select Branch State (Supports single or multiple branches) */}
            {viewState === "select_branch" && nearbyBranches.length > 0 && (
                <Animated.View
                    entering={FadeInUp.duration(400)}
                    className="flex-1 px-6 justify-between py-4"
                >
                    <View className="flex-1">
                        {/* Header info */}
                        <View className="items-center mt-2 mb-4">
                            <View className="w-14 h-14 rounded-full bg-emerald-50 items-center justify-center mb-3">
                                <View className="w-10 h-10 rounded-full bg-emerald-500 items-center justify-center shadow-md shadow-emerald-500/30">
                                    <Ionicons name="business" size={20} color="white" />
                                </View>
                            </View>
                            <Text className="text-2xl font-lato-black text-gray-900 text-center mb-1">
                                {nearbyBranches.length > 1 ? "Select Your Branch" : "Branch Available!"}
                            </Text>
                            <Text className="text-xs font-lato text-gray-500 text-center px-2">
                                {nearbyBranches.length > 1
                                    ? `Found ${nearbyBranches.length} branches serving ${detectedCity}. Choose the branch to manage your deals.`
                                    : `Found a SquarFT branch serving ${detectedCity}.`}
                            </Text>
                            {(detectedAddress || detectedCity) && (
                                <View className="flex-row items-center justify-center mt-2.5 px-3 py-1 bg-white border border-gray-200 rounded-full max-w-[90%]">
                                    <Ionicons name="location-sharp" size={12} color="#4A43EC" style={{ marginRight: 4 }} />
                                    <Text numberOfLines={1} className="text-[11px] font-lato text-gray-700">
                                        {detectedAddress || detectedCity}
                                    </Text>
                                </View>
                            )}
                        </View>

                        {/* Scrollable list of branch cards */}
                        <ScrollView
                            className="flex-1 -mx-1 px-1"
                            showsVerticalScrollIndicator={false}
                            contentContainerStyle={{ paddingBottom: 16 }}
                        >
                            {nearbyBranches.map((branch, index) => {
                                const isSelected = selectedBranchId === branch.id;
                                return (
                                    <TouchableOpacity
                                        key={branch.id || `branch-${index}`}
                                        onPress={() => setSelectedBranchId(branch.id)}
                                        activeOpacity={0.85}
                                        className={`p-4 rounded-2xl mb-3 border ${
                                            isSelected
                                                ? "border-[#4A43EC] bg-indigo-50/40"
                                                : "border-gray-200 bg-white"
                                        }`}
                                    >
                                        <View className="flex-row items-start justify-between">
                                            {/* Radio button + branch info */}
                                            <View className="flex-row items-start flex-1 mr-2">
                                                <View
                                                    className={`w-5 h-5 rounded-full mt-0.5 mr-3 items-center justify-center ${
                                                        isSelected
                                                            ? "bg-[#4A43EC]"
                                                            : "border-2 border-gray-300 bg-white"
                                                    }`}
                                                >
                                                    {isSelected && (
                                                        <Ionicons name="checkmark" size={12} color="white" />
                                                    )}
                                                </View>

                                                <View className="flex-1">
                                                    <View className="flex-row items-center flex-wrap gap-1.5 mb-1">
                                                        <Text className="text-base font-lato-bold text-gray-900">
                                                            {branch.name}
                                                        </Text>
                                                        {branch.isNearest && (
                                                            <View className="bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                                                                <Text className="text-[10px] font-lato-bold text-emerald-700">
                                                                    NEAREST
                                                                </Text>
                                                            </View>
                                                        )}
                                                    </View>

                                                    <Text className="text-xs font-lato text-gray-500 mb-1">
                                                        {branch.city}, {branch.state || "India"}
                                                    </Text>

                                                    {branch.address && (
                                                        <Text
                                                            numberOfLines={2}
                                                            className="text-[11px] font-lato text-gray-500 leading-4"
                                                        >
                                                            {branch.address}
                                                        </Text>
                                                    )}
                                                </View>
                                            </View>

                                            {/* Distance pill */}
                                            {branch.distanceKm !== null && branch.distanceKm !== undefined && (
                                                <View className="bg-white border border-gray-100 px-2.5 py-1 rounded-full items-center shrink-0">
                                                    <Text className="text-[11px] font-lato-bold text-[#4A43EC]">
                                                        {branch.distanceKm} km
                                                    </Text>
                                                </View>
                                            )}
                                        </View>
                                    </TouchableOpacity>
                                );
                            })}
                        </ScrollView>
                    </View>

                    {/* Action Bar */}
                    <View className="pt-3 border-t border-gray-100 space-y-2.5">
                        <TouchableOpacity
                            disabled={!selectedBranch || isAssigning}
                            onPress={handleConfirmBranch}
                            activeOpacity={0.85}
                            className={`w-full py-4 rounded-xl items-center justify-center shadow-md shadow-[#4A43EC]/30 ${
                                isAssigning ? "bg-[#4A43EC]/70" : "bg-[#4A43EC]"
                            }`}
                        >
                            {isAssigning ? (
                                <ActivityIndicator size="small" color="white" />
                            ) : (
                                <Text className="text-white font-lato-bold text-base">
                                    {selectedBranch ? `Confirm & Continue with ${selectedBranch.name}` : "Confirm & Continue"}
                                </Text>
                            )}
                        </TouchableOpacity>
                    </View>
                </Animated.View>
            )}

            {/* State 5: Coming Soon UI (Zepto / Cars24 Style) */}
            {viewState === "coming_soon" && (
                <Animated.View
                    entering={FadeInUp.duration(400)}
                    className="flex-1 px-6"
                >
                    <ScrollView
                        showsVerticalScrollIndicator={false}
                        contentContainerStyle={{
                            flexGrow: 1,
                            justifyContent: "space-between",
                            alignItems: "center",
                            paddingVertical: 16,
                        }}
                    >
                        <View className="flex-1 items-center justify-center w-full py-4">
                            {/* Coming Soon Illustration */}
                            <View className="w-full max-w-[280px] h-[190px] rounded-3xl overflow-hidden mb-6 items-center justify-center bg-white shadow-sm border border-gray-100">
                                <Image
                                    source={comingSoonIllustration}
                                    style={{ width: "100%", height: "100%" }}
                                    resizeMode="contain"
                                />
                            </View>

                            {/* Coming Soon Pill */}
                            <View className="bg-amber-100 border border-amber-200 px-3.5 py-1 rounded-full mb-3">
                                <Text className="text-xs font-lato-bold text-amber-900 tracking-wider">
                                    COMING SOON
                                </Text>
                            </View>

                            <Text className="text-2xl font-lato-black text-gray-900 text-center mb-2">
                                {detectedCity ? `We're not in ${detectedCity} yet!` : "Coming to your city soon!"}
                            </Text>

                            <Text className="text-sm font-lato text-gray-500 text-center leading-5 max-w-[280px]">
                                SquarFT is expanding rapidly. We haven&apos;t launched our partner branch network in {detectedCity || "your city"} yet.
                            </Text>
                        </View>

                        {/* Footer Action */}
                        <View className="w-full pt-4">
                            <TouchableOpacity
                                onPress={handleStartDetection}
                                activeOpacity={0.85}
                                className="w-full bg-[#4A43EC] py-4 rounded-xl flex-row items-center justify-center shadow-md shadow-[#4A43EC]/30"
                            >
                                <Ionicons name="refresh" size={18} color="white" style={{ marginRight: 8 }} />
                                <Text className="text-white font-lato-bold text-base">Retry Current Location</Text>
                            </TouchableOpacity>
                        </View>
                    </ScrollView>
                </Animated.View>
            )}
        </SafeAreaView>
    );
}
