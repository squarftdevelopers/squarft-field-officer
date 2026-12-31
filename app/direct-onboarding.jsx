import { Ionicons } from "@expo/vector-icons";
import { Stack, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
    ActivityIndicator,
    FlatList,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { directOnboardingAPI } from "../services/api";

const isValidCoordinate = (value, maxAbs) =>
    value != null && value !== "" && Number.isFinite(Number(value)) && Math.abs(Number(value)) <= maxAbs;

const hasCompleteStep1Location = (project) =>
    Boolean(
        project?.location &&
        project?.city &&
        project?.state &&
        /^[0-9]{6}$/.test(String(project?.pincode || "").trim()) &&
        isValidCoordinate(project?.latitude, 90) &&
        isValidCoordinate(project?.longitude, 180)
    );

export default function DirectOnboardingScreen() {
    const [stage, setStage] = useState("developer"); // "developer" | "project" | "name"
    const [developers, setDevelopers] = useState([]);
    const [loadingDevs, setLoadingDevs] = useState(true);
    const [devQuery, setDevQuery] = useState("");
    const [selectedDeveloper, setSelectedDeveloper] = useState(null);

    const [projects, setProjects] = useState([]);
    const [loadingProjects, setLoadingProjects] = useState(false);
    const [selectedProject, setSelectedProject] = useState(null);

    const [newProjectName, setNewProjectName] = useState("");
    const [error, setError] = useState("");
    const [submitting, setSubmitting] = useState(false);

    const loadDevelopers = useCallback(async () => {
        setLoadingDevs(true);
        setError("");
        try {
            const res = await directOnboardingAPI.getDevelopers();
            setDevelopers(res?.data || []);
        } catch (err) {
            setError(err.response?.data?.message || "Failed to load developers.");
        } finally {
            setLoadingDevs(false);
        }
    }, []);

    useEffect(() => {
        let active = true;
        directOnboardingAPI.getDevelopers()
            .then((res) => {
                if (active) setDevelopers(res?.data || []);
            })
            .catch((err) => {
                if (active) setError(err.response?.data?.message || "Failed to load developers.");
            })
            .finally(() => {
                if (active) setLoadingDevs(false);
            });
        return () => { active = false; };
    }, []);

    const filteredDevelopers = useMemo(() => {
        const q = devQuery.trim().toLowerCase();
        if (!q) return developers;
        return developers.filter((dev) =>
            [dev.name, dev.company_name, dev.phone]
                .filter(Boolean)
                .some((val) => String(val).toLowerCase().includes(q))
        );
    }, [developers, devQuery]);

    const handleSelectDeveloper = async (developer) => {
        setSelectedDeveloper(developer);
        setSelectedProject(null);
        setError("");
        setStage("project");
        setLoadingProjects(true);
        try {
            const res = await directOnboardingAPI.getDeveloperProjects(developer.id);
            setProjects(res?.data || []);
        } catch (err) {
            setProjects([]);
            setError(err.response?.data?.message || "Failed to load developer projects.");
        } finally {
            setLoadingProjects(false);
        }
    };

    const handleSelectProject = (project) => {
        if (!hasCompleteStep1Location(project)) {
            setError("This project is missing address or map coordinates. Please select another project.");
            return;
        }
        setError("");
        setSelectedProject(project);
        setStage("name");
    };

    const handleBack = () => {
        if (submitting) return;
        setError("");
        if (stage === "name") {
            setStage("project");
        } else if (stage === "project") {
            setStage("developer");
            setSelectedDeveloper(null);
            setProjects([]);
        } else {
            router.back();
        }
    };

    const handleCreateDraft = async () => {
        const trimmedName = newProjectName.trim();
        if (trimmedName.length < 3) {
            setError("Project name must be at least 3 characters.");
            return;
        }
        if (!selectedDeveloper || !selectedProject) {
            setError("Select a developer and an existing project first.");
            return;
        }

        setSubmitting(true);
        setError("");
        try {
            const res = await directOnboardingAPI.createDraft({
                developerId: selectedDeveloper.id,
                sourceProjectId: selectedProject.id,
                name: trimmedName,
            });
            const createdProjectId = res?.data?.project_id;
            if (!createdProjectId) {
                throw new Error("Draft creation did not return a project ID.");
            }
            router.replace({
                pathname: "/onboarding/project-form",
                params: {
                    directProjectId: createdProjectId,
                    mode: "direct",
                },
            });
        } catch (err) {
            setError(err.response?.data?.message || err.message || "Failed to start direct onboarding.");
        } finally {
            setSubmitting(false);
        }
    };

    const titleMap = {
        developer: "Select Developer",
        project: "Select Existing Project",
        name: "New Project Name",
    };

    const subtitleMap = {
        developer: "Choose an existing developer who already has an uploaded project.",
        project: "We will copy address, map pin, and contacts from this project and skip Step 1.",
        name: "Enter the name for the new project under the same developer.",
    };

    const stepIndex = stage === "developer" ? 1 : stage === "project" ? 2 : 3;

    return (
        <View className="flex-1 bg-[#4A43EC]">
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar style="light" />
            <SafeAreaView edges={["top"]} className="bg-[#4A43EC]">
                <View className="px-5 pb-6 pt-3">
                    <View className="flex-row items-center justify-between">
                        <TouchableOpacity
                            onPress={handleBack}
                            disabled={submitting}
                            className="h-9 w-9 items-center justify-center rounded-full bg-white/15"
                        >
                            <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
                        </TouchableOpacity>
                        <Text className="text-[16px] font-lato-bold text-white">Direct Onboarding</Text>
                        <Text className="text-[12px] font-lato-bold text-white/80">{stepIndex}/3</Text>
                    </View>

                    <Text className="mt-5 text-[20px] font-lato-bold text-white">{titleMap[stage]}</Text>
                    <Text className="mt-1 text-[12px] leading-4 text-white/80">{subtitleMap[stage]}</Text>

                    <View className="mt-4 flex-row gap-2">
                        {[1, 2, 3].map((idx) => (
                            <View
                                key={idx}
                                className={`h-1.5 flex-1 rounded-full ${idx <= stepIndex ? "bg-white" : "bg-white/30"}`}
                            />
                        ))}
                    </View>
                </View>
            </SafeAreaView>

            <KeyboardAvoidingView
                behavior={Platform.OS === "ios" ? "padding" : undefined}
                className="flex-1 rounded-t-[24px] bg-[#F8F9FE]"
            >
                {error ? (
                    <View className="mx-5 mt-4 flex-row items-start rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5">
                        <Ionicons name="alert-circle" size={16} color="#DC2626" style={{ marginTop: 1 }} />
                        <Text className="ml-2 flex-1 text-[12px] font-lato-medium text-red-700">{error}</Text>
                    </View>
                ) : null}

                {stage === "developer" && (
                    <View className="flex-1 px-5 pt-4">
                        <View className="mb-3 h-11 flex-row items-center rounded-xl border border-[#E2E8F0] bg-white px-3">
                            <Ionicons name="search-outline" size={17} color="#64748B" />
                            <TextInput
                                value={devQuery}
                                onChangeText={setDevQuery}
                                placeholder="Search developer name, company or phone"
                                placeholderTextColor="#94A3B8"
                                className="ml-2 flex-1 text-[13px] text-[#0F172A]"
                                autoCapitalize="none"
                                autoCorrect={false}
                            />
                            {devQuery ? (
                                <TouchableOpacity onPress={() => setDevQuery("")}>
                                    <Ionicons name="close-circle" size={17} color="#94A3B8" />
                                </TouchableOpacity>
                            ) : null}
                        </View>

                        {loadingDevs ? (
                            <View className="flex-1 items-center justify-center">
                                <ActivityIndicator size="large" color="#4A43EC" />
                                <Text className="mt-3 text-[12px] text-[#64748B]">Loading mapped developers...</Text>
                            </View>
                        ) : filteredDevelopers.length === 0 ? (
                            <View className="flex-1 items-center justify-center px-6">
                                <View className="h-14 w-14 items-center justify-center rounded-2xl bg-[#EEF2FF]">
                                    <Ionicons name="business-outline" size={26} color="#4A43EC" />
                                </View>
                                <Text className="mt-4 text-center text-[15px] font-lato-bold text-[#0F172A]">
                                    No existing developers available
                                </Text>
                                <Text className="mt-1.5 text-center text-[12px] leading-5 text-[#64748B]">
                                    Direct onboarding is available for developers mapped to you who already have at least one uploaded project.
                                </Text>
                                <TouchableOpacity
                                    onPress={loadDevelopers}
                                    className="mt-5 rounded-xl bg-[#4A43EC] px-5 py-2.5"
                                >
                                    <Text className="text-[12px] font-lato-bold text-white">Retry</Text>
                                </TouchableOpacity>
                            </View>
                        ) : (
                            <FlatList
                                data={filteredDevelopers}
                                keyExtractor={(item) => String(item.id)}
                                showsVerticalScrollIndicator={false}
                                contentContainerStyle={{ paddingBottom: 32, gap: 10 }}
                                renderItem={({ item }) => (
                                    <TouchableOpacity
                                        activeOpacity={0.8}
                                        onPress={() => handleSelectDeveloper(item)}
                                        className="rounded-2xl border border-[#E2E8F0] bg-white p-4"
                                    >
                                        <View className="flex-row items-center justify-between">
                                            <View className="mr-3 flex-1">
                                                <Text className="text-[14px] font-lato-bold text-[#0F172A]" numberOfLines={1}>
                                                    {item.company_name || item.name || "Developer"}
                                                </Text>
                                                {item.company_name && item.name ? (
                                                    <Text className="mt-0.5 text-[12px] text-[#475569]" numberOfLines={1}>
                                                        {item.name}
                                                    </Text>
                                                ) : null}
                                                {item.phone ? (
                                                    <Text className="mt-1 text-[11px] text-[#64748B]">{item.phone}</Text>
                                                ) : null}
                                            </View>
                                            <View className="items-end">
                                                <View className="rounded-full bg-[#EEF2FF] px-2.5 py-1">
                                                    <Text className="text-[10px] font-lato-bold text-[#4A43EC]">
                                                        {item.project_count} {item.project_count === 1 ? "project" : "projects"}
                                                    </Text>
                                                </View>
                                                <Ionicons name="chevron-forward" size={18} color="#94A3B8" style={{ marginTop: 6 }} />
                                            </View>
                                        </View>
                                    </TouchableOpacity>
                                )}
                            />
                        )}
                    </View>
                )}

                {stage === "project" && (
                    <View className="flex-1 px-5 pt-4">
                        <View className="mb-3 flex-row items-center rounded-xl border border-[#E0E7FF] bg-[#EEF2FF] px-3.5 py-2.5">
                            <Ionicons name="business" size={16} color="#4A43EC" />
                            <View className="ml-2.5 flex-1">
                                <Text className="text-[10px] font-lato-bold uppercase text-[#4A43EC]">Selected developer</Text>
                                <Text className="text-[13px] font-lato-bold text-[#1E1B4B]" numberOfLines={1}>
                                    {selectedDeveloper?.company_name || selectedDeveloper?.name}
                                </Text>
                            </View>
                            <TouchableOpacity onPress={handleBack}>
                                <Text className="text-[11px] font-lato-bold text-[#4A43EC]">Change</Text>
                            </TouchableOpacity>
                        </View>

                        {loadingProjects ? (
                            <View className="flex-1 items-center justify-center">
                                <ActivityIndicator size="large" color="#4A43EC" />
                                <Text className="mt-3 text-[12px] text-[#64748B]">Loading projects...</Text>
                            </View>
                        ) : projects.length === 0 ? (
                            <View className="flex-1 items-center justify-center px-6">
                                <Ionicons name="folder-open-outline" size={34} color="#CBD5E1" />
                                <Text className="mt-3 text-center text-[14px] font-lato-bold text-[#475569]">
                                    No uploaded projects found for this developer
                                </Text>
                            </View>
                        ) : (
                            <FlatList
                                data={projects}
                                keyExtractor={(item) => String(item.id)}
                                showsVerticalScrollIndicator={false}
                                contentContainerStyle={{ paddingBottom: 32, gap: 10 }}
                                renderItem={({ item }) => {
                                    const usable = hasCompleteStep1Location(item);
                                    return (
                                        <TouchableOpacity
                                            activeOpacity={0.8}
                                            onPress={() => handleSelectProject(item)}
                                            className={`rounded-2xl border p-4 ${
                                                usable ? "border-[#E2E8F0] bg-white" : "border-amber-200 bg-amber-50/50"
                                            }`}
                                        >
                                            <View className="flex-row items-start justify-between">
                                                <View className="mr-3 flex-1">
                                                    <Text className="text-[14px] font-lato-bold text-[#0F172A]" numberOfLines={1}>
                                                        {item.name}
                                                    </Text>
                                                    <Text className="mt-0.5 text-[12px] text-[#64748B]" numberOfLines={2}>
                                                        {[item.location, item.city, item.state, item.pincode].filter(Boolean).join(", ") || "Address missing"}
                                                    </Text>
                                                </View>
                                                <Ionicons name="chevron-forward" size={18} color={usable ? "#4A43EC" : "#D97706"} />
                                            </View>

                                            {item.contact_person || item.responsible_person_name ? (
                                                <View className="mt-2.5 flex-row flex-wrap gap-2">
                                                    {item.contact_person ? (
                                                        <View className="rounded-lg bg-[#F1F5F9] px-2 py-1">
                                                            <Text className="text-[10px] text-[#475569]">
                                                                Contact: {item.contact_person}
                                                            </Text>
                                                        </View>
                                                    ) : null}
                                                    {item.responsible_person_name ? (
                                                        <View className="rounded-lg bg-[#F1F5F9] px-2 py-1">
                                                            <Text className="text-[10px] text-[#475569]">
                                                                Responsible: {item.responsible_person_name}
                                                            </Text>
                                                        </View>
                                                    ) : null}
                                                </View>
                                            ) : null}

                                            {!usable ? (
                                                <Text className="mt-2 text-[11px] font-lato-medium text-amber-700">
                                                    Missing full address or map coordinates — choose another project.
                                                </Text>
                                            ) : null}
                                        </TouchableOpacity>
                                    );
                                }}
                            />
                        )}
                    </View>
                )}

                {stage === "name" && (
                    <ScrollView
                        className="flex-1 px-5 pt-5"
                        contentContainerStyle={{ paddingBottom: 40 }}
                        keyboardShouldPersistTaps="handled"
                    >
                        <Text className="mb-1.5 text-[12px] font-lato-bold text-[#334155]">New Project Name *</Text>
                        <TextInput
                            value={newProjectName}
                            onChangeText={(value) => {
                                setNewProjectName(value);
                                if (error) setError("");
                            }}
                            placeholder="e.g. Grand Heights Phase 2"
                            placeholderTextColor="#94A3B8"
                            className="h-12 rounded-xl border border-[#CBD5E1] bg-white px-3.5 text-[14px] text-[#0F172A]"
                            autoFocus
                            editable={!submitting}
                        />
                        <Text className="mt-1.5 text-[11px] text-[#64748B]">
                            Step 1 is skipped and disabled. You will start directly from Step 2 (Property Type).
                        </Text>

                        <View className="mt-5 rounded-2xl border border-[#E2E8F0] bg-white p-4">
                            <View className="mb-3 flex-row items-center justify-between border-b border-[#F1F5F9] pb-2.5">
                                <Text className="text-[12px] font-lato-bold uppercase tracking-wide text-[#475569]">
                                    Copied from existing project
                                </Text>
                                <View className="rounded-full bg-emerald-50 px-2 py-0.5">
                                    <Text className="text-[10px] font-lato-bold text-emerald-700">Same developer</Text>
                                </View>
                            </View>

                            {[
                                ["Developer", selectedDeveloper?.company_name || selectedDeveloper?.name],
                                ["Source project", selectedProject?.name],
                                ["Address", [selectedProject?.location, selectedProject?.city, selectedProject?.state, selectedProject?.pincode].filter(Boolean).join(", ")],
                                ["Map pin", `${selectedProject?.latitude}, ${selectedProject?.longitude}`],
                                ["Contact person", [selectedProject?.contact_person, selectedProject?.contact_number].filter(Boolean).join(" · ") || "—"],
                                ["Responsible person", [selectedProject?.responsible_person_name, selectedProject?.responsible_person_contact].filter(Boolean).join(" · ") || "—"],
                                ["Sales officer", [selectedProject?.sales_officer_name, selectedProject?.sales_officer_contact].filter(Boolean).join(" · ") || "—"],
                            ].map(([label, value]) => (
                                <View key={label} className="mb-2.5">
                                    <Text className="text-[10px] font-lato-bold uppercase text-[#94A3B8]">{label}</Text>
                                    <Text className="mt-0.5 text-[12px] font-lato-medium text-[#0F172A]">{value}</Text>
                                </View>
                            ))}

                            <View className="mt-1 flex-row items-center rounded-xl bg-[#EEF2FF] px-3 py-2">
                                <Ionicons name="shield-checkmark-outline" size={15} color="#4A43EC" />
                                <Text className="ml-2 flex-1 text-[11px] text-[#3730A3]">
                                    No new accounts will be created for builder, marketing, or responsible person.
                                </Text>
                            </View>
                        </View>

                        <TouchableOpacity
                            activeOpacity={0.85}
                            disabled={submitting || newProjectName.trim().length < 3}
                            onPress={handleCreateDraft}
                            className={`mt-6 h-12 flex-row items-center justify-center rounded-xl ${
                                submitting || newProjectName.trim().length < 3 ? "bg-[#CBD5E1]" : "bg-[#4A43EC]"
                            }`}
                        >
                            {submitting ? (
                                <ActivityIndicator size="small" color="#FFFFFF" />
                            ) : (
                                <>
                                    <Text className="text-[14px] font-lato-bold text-white">Continue to Step 2</Text>
                                    <Ionicons name="arrow-forward" size={16} color="#FFFFFF" style={{ marginLeft: 6 }} />
                                </>
                            )}
                        </TouchableOpacity>
                    </ScrollView>
                )}
            </KeyboardAvoidingView>
        </View>
    );
}
