import useAcquisitionDraft from "../hooks/useAcquisitionDraft";
import * as FileSystem from "expo-file-system/legacy";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import {
    RecordingPresets,
    requestRecordingPermissionsAsync,
    setAudioModeAsync,
    useAudioPlayer,
    useAudioPlayerStatus,
    useAudioRecorder,
    useAudioRecorderState,
} from "expo-audio";
import { useEffect, useMemo, useRef, useState } from "react";
import {
    ActivityIndicator,
    BackHandler,
    Alert,
    Dimensions,
    Image,
    Platform,
    Pressable,
    ScrollView,
    StatusBar,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { SafeAreaView } from "react-native-safe-area-context";
import { useDispatch, useSelector } from "react-redux";
import { addProject } from "../store/slices/projectsSlice";
import { fetchDashboard } from "../store/slices/dashboardSlice";
import { leadsAPI } from "../services/api";
import LocationMapPicker from "./LocationMapPicker";

const { width } = Dimensions.get("window");

const steps = ["1 Info", "2 Location", "3 Stage", "4 Notes"];
const ANDROID_KEYBOARD_EXTRA_SCROLL = 72;
const ANDROID_KEYBOARD_EXTRA_HEIGHT = 240;
const IOS_KEYBOARD_EXTRA_SCROLL = 40;
const IOS_KEYBOARD_EXTRA_HEIGHT = 66;
const ANDROID_CONTENT_BOTTOM_PADDING = 180;
const IOS_CONTENT_BOTTOM_PADDING = 140;
const mainTypes = [
    {
        id: "Residential",
        label: "Residential",
        image: require("../assets/icons/property-types/House2.png"),
        cloudImage: require("../assets/icons/property-types/Clouds.png"),
    },
    {
        id: "Commercial",
        label: "Commercial",
        image: require("../assets/icons/property-types/commercial.png"),
    },
];

const subTypesData = {
    Residential: [
        { id: "Plot", label: "Plot", image: require("../assets/icons/property-types/plot.png") },
        { id: "Villa", label: "Villa", image: require("../assets/icons/property-types/villa.png") },
        { id: "Apartment", label: "Apartment", image: require("../assets/icons/property-types/apartment.png") },
        { id: "Rowhouse", label: "Rowhouse", image: require("../assets/icons/property-types/rowhouse.png") },
    ],
    Commercial: [
        { id: "Shop", label: "Shop", image: require("../assets/icons/property-types/Shop.png") },
        { id: "Showroom", label: "Showroom", image: require("../assets/icons/property-types/showroom.png") },
        { id: "Office", label: "Office", image: require("../assets/icons/property-types/office.png") },
    ],
};

const subTypeOptions = {
    Rowhouse: ["1bhk", "2bhk", "3bhk", "4bhk", "5+bhk"],
    Apartment: ["1bhk", "2bhk", "3bhk", "4bhk", "5+bhk"],
    Office: ["Ready to move", "Co-working", "Bare shell"],
};
const leadStages = ["New Lead"];
const interactionTypes = ["Call", "Site Visit", "Office Visit", "Reference"];
const priorities = ["Hot", "Warm", "Cold"];
const followUpTimeOptions = [
    "09:00 AM",
    "10:00 AM",
    "11:00 AM",
    "12:00 PM",
    "02:00 PM",
    "03:00 PM",
    "04:00 PM",
    "05:00 PM",
    "06:00 PM",
];

function formatDuration(durationMillis = 0) {
    const totalSeconds = Math.max(0, Math.floor(durationMillis / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = String(totalSeconds % 60).padStart(2, "0");

    return `${minutes}:${seconds}`;
}

function formatFollowUpDate(date) {
    return date.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
}

function getFollowUpDateLabel(date, index) {
    if (index === 0) return "Today";
    if (index === 1) return "Tomorrow";

    return date.toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
    });
}

function createProjectId(projectName) {
    const slug = projectName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");

    return `${slug || "project"}-${Date.now()}`;
}

function formatAddedDate(date) {
    return date.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
}

function resetLeadForm() {
    return {
        projectName: "",
        builderName: "",
        otherNumber: "",
        city: "",
        area: "",
        colony: "",
        fullAddress: "",
        state: "",
        pincode: "",
        builderNotes: "",
        followUpDate: "",
        followUpISO: null,
    };
}

function Field({ label, placeholder, value, onChangeText, keyboardType, containerClassName = "" }) {
    return (
        <View className={containerClassName}>
            <Text className="mb-1.5 text-xs font-lato-bold text-black">{label}</Text>
            <View className="h-12 justify-center rounded-xl border border-gray-200 bg-white px-4">
                <TextInput
                    value={value}
                    onChangeText={onChangeText}
                    placeholder={placeholder}
                    placeholderTextColor="#9CA3AF"
                    keyboardType={keyboardType}
                    className="text-[13px] font-lato text-gray-800"
                    style={{ paddingVertical: 0, textAlignVertical: "center", includeFontPadding: false }}
                />
            </View>
        </View>
    );
}

function Chip({ label, active, onPress }) {
    return (
        <TouchableOpacity
            activeOpacity={0.82}
            onPress={onPress}
            className={`mb-2 mr-2 h-9 items-center justify-center rounded-full px-4 ${
                active ? "bg-[#4A43EC]" : "border border-gray-200 bg-white"
            }`}
            style={{
                borderRadius: 9999,
                outlineWidth: 0,
                ...(active ? {
                    shadowColor: "#4A43EC",
                    shadowOffset: { width: 0, height: 3 },
                    shadowOpacity: 0.14,
                    shadowRadius: 6,
                    elevation: 2,
                } : {})
            }}
        >
            <Text className={`text-xs font-lato-bold ${active ? "text-white" : "text-gray-600"}`}>
                {label}
            </Text>
        </TouchableOpacity>
    );
}

function CategoryImageCard({ item, active, onPress }) {
    return (
        <TouchableOpacity
            activeOpacity={0.82}
            onPress={onPress}
            className="relative mb-3 overflow-hidden rounded-xl border bg-white"
            style={{
                borderColor: active ? "#4A43EC" : "#F3F4F6",
                backgroundColor: active ? "#F4F7FF" : "#FFFFFF",
                width: (width - 50) / 2,
                height: 96,
                shadowColor: "#111827",
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.06,
                shadowRadius: 4,
                elevation: 1,
            }}
        >
            <Text className="absolute left-2.5 top-2 z-10 text-[10px] font-lato-bold text-black" numberOfLines={1}>
                {item.label}
            </Text>
            <View className="flex-1 items-end justify-end">
                <Image
                    source={item.image}
                    className="h-[70%] w-[80%]"
                    resizeMode="contain"
                />
            </View>
        </TouchableOpacity>
    );
}

function TypeImageCard({ item, active, onPress }) {
    return (
        <TouchableOpacity
            activeOpacity={0.82}
            onPress={onPress}
            className="mb-3 mr-3 items-center overflow-hidden rounded-lg border bg-white"
            style={{
                borderColor: active ? "#4A43EC" : "#F3F4F6",
                backgroundColor: active ? "#F4F7FF" : "#FFFFFF",
                width: width * 0.22,
                height: 80,
                shadowColor: "#111827",
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.06,
                shadowRadius: 4,
                elevation: 1,
            }}
        >
            <Text
                className={`mb-0.5 mt-1.5 text-[9px] font-lato-bold ${
                    active ? "text-[#4A43EC]" : "text-black"
                }`}
                numberOfLines={1}
            >
                {item.label}
            </Text>
            <View className="w-full flex-1 justify-end">
                <Image source={item.image} className="h-[60%] w-full" resizeMode="contain" />
            </View>
        </TouchableOpacity>
    );
}

function SubTypeDropdown({ propertyType, subType, open, onToggle, onSelect }) {
    if (!propertyType || !subTypeOptions[propertyType]) return null;

    return (
        <View>
            <Text className="mb-1.5 text-xs font-lato-bold text-black">Configuration / Status</Text>
            <Pressable
                onPress={onToggle}
                className="h-12 flex-row items-center rounded-xl border border-gray-200 px-4"
            >
                <Text className={`flex-1 text-[13px] ${subType ? "text-gray-900" : "text-gray-400"}`}>
                    {subType || "Select option"}
                </Text>
                <Ionicons name={open ? "chevron-up" : "chevron-down"} size={20} color="#6B7280" />
            </Pressable>
            {open && (
                <View
                    className="mb-1 mt-1 overflow-hidden rounded-xl border border-gray-200 bg-white"
                    style={{
                        elevation: 3,
                        shadowColor: "#000",
                        shadowOffset: { width: 0, height: 2 },
                        shadowOpacity: 0.1,
                        shadowRadius: 4,
                    }}
                >
                    {subTypeOptions[propertyType].map((option, index) => (
                        <Pressable
                            key={option}
                            onPress={() => onSelect(option)}
                            className={`px-4 py-3 ${
                                index < subTypeOptions[propertyType].length - 1 ? "border-b border-gray-100" : ""
                            }`}
                        >
                            <Text className="text-[13px] text-gray-800">{option}</Text>
                        </Pressable>
                    ))}
                </View>
            )}
        </View>
    );
}

function RadioOption({ label, selected, onPress }) {
    return (
        <TouchableOpacity
            activeOpacity={0.7}
            onPress={onPress}
            className={`mb-3 h-12 flex-row items-center rounded-xl border px-4 ${
                selected ? "border-[#4A43EC] bg-[#F4F7FF]" : "border-gray-200 bg-white"
            }`}
        >
            <View
                className={`h-5 w-5 items-center justify-center rounded-full border-2 ${
                    selected ? "border-[#4A43EC]" : "border-[#D1D5DB]"
                }`}
            >
                {selected && <View className="h-2.5 w-2.5 rounded-full bg-[#4A43EC]" />}
            </View>
            <Text className={`ml-3 text-[13px] font-lato-bold ${selected ? "text-[#4A43EC]" : "text-gray-800"}`}>
                {label}
            </Text>
        </TouchableOpacity>
    );
}

function PriorityChip({ label, active, onPress }) {
    const colors = {
        Hot: { border: "#EF4444", text: "#EF4444", bg: "#FEE2E2" },
        Warm: { border: "#F97316", text: "#F97316", bg: "#FFEDD5" },
        Cold: { border: "#6B7280", text: "#6B7280", bg: "#F3F4F6" },
    };
    const style = colors[label] || colors.Cold;

    return (
        <TouchableOpacity
            activeOpacity={0.82}
            onPress={onPress}
            className="h-10 flex-1 items-center justify-center rounded-xl border"
            style={{
                borderColor: active ? style.border : "#E5E7EB",
                backgroundColor: active ? style.bg : "#FFFFFF",
            }}
        >
            <Text
                className="text-[13px] font-lato-bold"
                style={{ color: active ? style.text : "#9CA3AF" }}
            >
                {label}
            </Text>
        </TouchableOpacity>
    );
}

export default function ProjectLeadFormSheet({ onClose }) {
    const dispatch = useDispatch();
    const draftAccount = useSelector((state) => state.auth.mobile);
    const [currentStep, setCurrentStep] = useState(0);
    const [furthestStep, setFurthestStep] = useState(0);
    const [stepError, setStepError] = useState("");
    const [saving, setSaving] = useState(false);
    const scrollRef = useRef(null);
    const [form, setForm] = useState(resetLeadForm);
    const [category, setCategory] = useState("Residential");
    const [projectType, setProjectType] = useState("");
    const [subType, setSubType] = useState("");
    const [selectedTypes, setSelectedTypes] = useState([]);
    const [showSubTypeDropdown, setShowSubTypeDropdown] = useState(false);
    const [leadStage, setLeadStage] = useState("New Lead");
    const [interactionType, setInteractionType] = useState("Call");
    const [priority, setPriority] = useState("Hot");
    const [voiceNoteUri, setVoiceNoteUri] = useState(null);
    const [voiceNoteDuration, setVoiceNoteDuration] = useState(0);
    const [followUpPickerOpen, setFollowUpPickerOpen] = useState(false);
    const [followUpPickerStep, setFollowUpPickerStep] = useState("date");
    const [selectedFollowUpDate, setSelectedFollowUpDate] = useState(null);
    const [mapPickerVisible, setMapPickerVisible] = useState(false);
    const [pickedCoordinate, setPickedCoordinate] = useState(null);
    const visibleProjectTypes = subTypesData[category] ?? [];
    const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
    const recorderState = useAudioRecorderState(audioRecorder, 250);
    const voicePlayer = useAudioPlayer(voiceNoteUri ? { uri: voiceNoteUri } : null, {
        updateInterval: 250,
    });
    const voicePlayerStatus = useAudioPlayerStatus(voicePlayer);
    const isRecordingVoiceNote = recorderState.isRecording;
    const isPlayingVoiceNote = voicePlayerStatus.playing;
    const followUpDateOptions = useMemo(
        () =>
            Array.from({ length: 10 }, (_, index) => {
                const date = new Date();
                date.setDate(date.getDate() + index);

                return {
                    id: date.toISOString(),
                    label: getFollowUpDateLabel(date, index),
                    value: formatFollowUpDate(date),
                };
            }),
        []
    );

    const draft = useAcquisitionDraft(draftAccount || 'local', {
        form, currentStep, furthestStep, category, projectType, subType, selectedTypes, leadStage,
        interactionType, priority, voiceNoteUri, voiceNoteDuration, pickedCoordinate,
        selectedFollowUpDate: selectedFollowUpDate?.toISOString?.() || null,
        followUpPickerStep, showSubTypeDropdown,
    }, (saved) => {
        setForm({ ...resetLeadForm(), ...saved.form });
        setCurrentStep(Math.max(0, Math.min(steps.length - 1, saved.currentStep || 0)));
        setFurthestStep(Math.max(0, Math.min(steps.length - 1, Math.max(saved.furthestStep || 0, saved.currentStep || 0))));
        setCategory(saved.category || "Residential");
        setProjectType(saved.projectType || "");
        setSubType(saved.subType || "");
        setSelectedTypes(saved.selectedTypes || []);
        setLeadStage(saved.leadStage || "New Lead");
        setInteractionType(saved.interactionType || "Call");
        setPriority(saved.priority || "Hot");
        setVoiceNoteUri(saved.voiceNoteUri || null);
        setVoiceNoteDuration(saved.voiceNoteDuration || 0);
        setPickedCoordinate(saved.pickedCoordinate || null);
        setSelectedFollowUpDate(saved.selectedFollowUpDate ? new Date(saved.selectedFollowUpDate) : null);
        setFollowUpPickerStep(saved.followUpPickerStep || "date");
        setShowSubTypeDropdown(Boolean(saved.showSubTypeDropdown));
    });

    useEffect(() => {
        const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
            if (currentStep > 0) { setCurrentStep((step) => step - 1); setStepError(""); }
            // Stay in the acquisition form on step 1; the header arrow exits explicitly.
            return true;
        });
        return () => subscription.remove();
    }, [currentStep]);

    const setField = (field) => (value) => {
        setStepError("");
        setForm((current) => ({ ...current, [field]: value }));
    };

    const confirmMapAddress = (selection) => {
        setPickedCoordinate({
            latitude: selection.latitude,
            longitude: selection.longitude,
        });
        setForm((current) => ({
            ...current,
            fullAddress: selection.location || current.fullAddress,
            city: selection.city || current.city,
            state: selection.state || current.state,
            pincode: selection.pincode || current.pincode,
            area: current.area || selection.city || "",
        }));
        setMapPickerVisible(false);
    };

    const selectCategory = (nextCategory) => {
        setCategory(nextCategory);
        setProjectType("");
        setSubType("");
        setShowSubTypeDropdown(false);
    };

    const selectProjectType = (nextProjectType) => {
        setProjectType(nextProjectType);
        setSubType("");
        setShowSubTypeDropdown(false);
    };

    const selectSubType = (nextSubType) => {
        setSubType(nextSubType);
        setShowSubTypeDropdown(false);
    };

    const selectFollowUpDate = (dateOption) => {
        setSelectedFollowUpDate(dateOption);
        setFollowUpPickerStep("time");
    };

    const selectFollowUpTime = (timeOption) => {
        if (!selectedFollowUpDate) return;

        // Parse the ISO date from selectedFollowUpDate.id and apply the selected time
        const base = new Date(selectedFollowUpDate.id);
        const [time, meridiem] = timeOption.split(' ');
        let [hours, minutes] = time.split(':').map(Number);
        if (meridiem === 'PM' && hours !== 12) hours += 12;
        if (meridiem === 'AM' && hours === 12) hours = 0;
        base.setHours(hours, minutes, 0, 0);

        setForm((current) => ({
            ...current,
            followUpDate: `${selectedFollowUpDate.value}, ${timeOption}`,
            followUpISO: base.toISOString(),
        }));
        setFollowUpPickerOpen(false);
        setFollowUpPickerStep("date");
    };

    const toggleFollowUpPicker = () => {
        setFollowUpPickerOpen((open) => {
            if (!open) {
                setFollowUpPickerStep("date");
            }

            return !open;
        });
    };

    const handleAddPropertyType = () => {
        if (!category || !projectType) return;

        const exists = selectedTypes.find(
            (t) => t.category === category && t.projectType === projectType && t.subType === subType
        );
        if (exists) {
            Alert.alert("Already added", "This property type combination is already added.");
            return;
        }

        setSelectedTypes((prev) => [
            ...prev,
            {
                id: Date.now().toString(),
                category,
                projectType,
                subType,
            },
        ]);
        setStepError("");
        setProjectType("");
        setSubType("");
    };

    const getStepValidationError = (step) => {
        if (step === 0) {
            if (!form.projectName.trim()) return "Enter the project name before continuing.";
            if (!form.builderName.trim()) return "Enter the builder or developer name before continuing.";
            if (form.otherNumber && !/^\d{10}$/.test(form.otherNumber)) return "Enter a valid 10-digit number for the 3rd person we talked to.";
            if (selectedTypes.length === 0) return "Add at least one property type before continuing.";
        }

        return "";
    };

    const nextStep = () => {
        const validationError = getStepValidationError(currentStep);
        if (validationError) {
            setStepError(validationError);
            scrollRef.current?.scrollToPosition?.(0, 0, true);
            scrollRef.current?.scrollTo?.({ y: 0, animated: true });
            return;
        }

        setStepError("");
        if (currentStep < steps.length - 1) {
            setFurthestStep((step) => Math.max(step, currentStep + 1));
            setCurrentStep((step) => step + 1);
        }
    };

    const prevStep = () => {
        setStepError("");
        if (currentStep > 0) {
            setCurrentStep((step) => step - 1);
        }
    };

    const handleClose = async () => {
        await draft.flush();
        onClose();
    };

    const handleSave = async () => {
        for (let step = 0; step < steps.length; step += 1) {
            const validationError = getStepValidationError(step);
            if (validationError) {
                setCurrentStep(step);
                setStepError(validationError);
                return;
            }
        }

        const now = new Date();
        const projectName = form.projectName.trim();
        const developerName = form.builderName.trim();

        // Use pre-computed ISO string set during time selection
        const scheduled_time = form.followUpISO || null;

        const property_types = selectedTypes.map((t) => ({
            main_type: t.category,
            sub_type: t.projectType,
            configuration: t.subType || null,
        }));
        const primaryType = selectedTypes[0] || {};

        const payload = {
            project_name: projectName,
            builder_name: developerName,
            other_number: form.otherNumber.trim() || null,
            property_category: primaryType.category || null,
            property_subtype: primaryType.projectType || null,
            configuration: primaryType.subType || null,
            property_types,
            city: form.city.trim() || null,
            area: form.area.trim() || null,
            colony_landmark: form.colony.trim() || null,
            full_address: form.fullAddress.trim() || null,
            state: form.state.trim() || null,
            pincode: form.pincode.trim() || null,
            latitude: pickedCoordinate?.latitude || null,
            longitude: pickedCoordinate?.longitude || null,
            stage: 'new_lead',
            interaction_type: interactionType || null,
            remarks: form.builderNotes.trim() || null,
            scheduled_time,
            lead_temperature: priority.toLowerCase(),
            voice_note_duration_ms: voiceNoteUri ? Math.round(voiceNoteDuration || 0) : null,
        };

        try {
            setSaving(true);
            let requestPayload = payload;
            if (voiceNoteUri) {
                const extension = voiceNoteUri.split(".").pop()?.split(/[?#]/)[0]?.toLowerCase() || "m4a";
                const mimeTypes = {
                    aac: "audio/aac",
                    amr: "audio/amr",
                    mp3: "audio/mpeg",
                    m4a: "audio/mp4",
                    mp4: "audio/mp4",
                    ogg: "audio/ogg",
                    wav: "audio/wav",
                    webm: "audio/webm",
                };
                const formData = new FormData();
                Object.entries(payload).forEach(([key, value]) => {
                    if (value === null || value === undefined) return;
                    formData.append(key, typeof value === "object" ? JSON.stringify(value) : String(value));
                });
                formData.append("voice_note", {
                    uri: voiceNoteUri,
                    name: `acquisition-voice-note.${extension}`,
                    type: mimeTypes[extension] || "audio/mp4",
                });
                requestPayload = formData;
            }
            const response = await leadsAPI.createLead(requestPayload);

            // Optimistic local Redux update for instant UI
            const newFollowUpId = String(Date.now());
            const localFollowUps = scheduled_time ? [
                {
                    id: newFollowUpId,
                    projectId: response.data?.id?.toString() || createProjectId(projectName),
                    time: new Date(scheduled_time).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
                    note: form.builderNotes.trim() || 'Initial follow-up scheduled.',
                    status: priority,
                    tone: priority.toLowerCase() === "hot" ? "hot" : "warning",
                    isDone: false,
                    voice_note_url: voiceNoteUri || null,
                    site_photo_url: null,
                    meta: {
                        followUpType: (interactionType && ['Call', 'Site Visit', 'Office Visit', 'Reference'].includes(interactionType))
                            ? interactionType.toLowerCase().replace(' ', '_')
                            : 'call',
                        outcome: 'connected',
                        followUpStatus: priority.toLowerCase(),
                        nextAction: 'schedule_another_call',
                        nextFollowUpAt: scheduled_time,
                    }
                }
            ] : [];

            dispatch(
                addProject({
                    id: response.data?.id?.toString() || createProjectId(projectName),
                    projectName,
                    developerName,
                    otherNumber: form.otherNumber.trim(),
                    city: form.city.trim(),
                    location: form.area.trim(),
                    area: form.area.trim(),
                    colony: form.colony.trim(),
                    fullAddress: form.fullAddress.trim(),
                    state: form.state.trim(),
                    pincode: form.pincode.trim(),
                    category: primaryType.category || "",
                    projectType: selectedTypes.map(t => [t.category, t.projectType, t.subType].filter(Boolean).join(" - ")).join(" | "),
                    type: priority,
                    status: "New Lead",
                    statusType: "newLead",
                    nextAction: "Call builder",
                    lastContact: "Not contacted",
                    addedOn: formatAddedDate(now),
                    createdAt: now.toISOString(),
                    leadStage,
                    interactionType,
                    builderNotes: form.builderNotes.trim(),
                    plannedFollowUpAt: form.followUpDate,
                    voiceNoteUri,
                    voiceNoteDuration,
                    journeyStage: "New Lead Added",
                    followUps: localFollowUps,
                    meetings: [],
                }),
            );

            // Refresh dashboard metrics
            dispatch(fetchDashboard());

            await draft.clear();

            // Reset form
            setForm(resetLeadForm());
            setCategory("Residential");
            setProjectType("");
            setSubType("");
            setSelectedTypes([]);
            setLeadStage("New Lead");
            setInteractionType("Call");
            setPriority("Hot");
            setVoiceNoteUri(null);
            setVoiceNoteDuration(0);
            setMapPickerVisible(false);
            setPickedCoordinate(null);
            handleClose();
        } catch (error) {
            Alert.alert(
                "Failed to save",
                error.response?.data?.message || "Could not create lead. Please try again.",
            );
        } finally {
            setSaving(false);
        }
    };

    const startVoiceRecording = async () => {
        try {
            const permission = await requestRecordingPermissionsAsync();

            if (!permission.granted) {
                Alert.alert("Microphone permission needed", "Please allow microphone access to record a voice note.");
                return;
            }

            if (isPlayingVoiceNote) {
                voicePlayer.pause();
            }

            setVoiceNoteUri(null);
            setVoiceNoteDuration(0);
            await setAudioModeAsync({
                allowsRecording: true,
                playsInSilentMode: true,
            });
            await audioRecorder.prepareToRecordAsync();
            audioRecorder.record();
        } catch {
            Alert.alert("Recording failed", "Could not start voice recording. Please try again.");
        }
    };

    const stopVoiceRecording = async () => {
        try {
            const duration = recorderState.durationMillis;

            await audioRecorder.stop();
            await setAudioModeAsync({
                allowsRecording: false,
                playsInSilentMode: true,
            });

            const uri = audioRecorder.uri || recorderState.url;
            if (uri) {
                const directory = `${FileSystem.documentDirectory}acquisition-voice/`;
                await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
                const persistedUri = `${directory}${Date.now()}.m4a`;
                await FileSystem.copyAsync({ from: uri, to: persistedUri });
                setVoiceNoteUri(persistedUri);
                setVoiceNoteDuration(duration);
            }
        } catch {
            Alert.alert("Recording failed", "Could not save the voice note. Please try again.");
        }
    };

    const toggleVoiceRecording = () => {
        if (isRecordingVoiceNote) {
            stopVoiceRecording();
            return;
        }

        startVoiceRecording();
    };

    const toggleVoicePlayback = async () => {
        if (!voiceNoteUri) return;

        if (isPlayingVoiceNote) {
            voicePlayer.pause();
            return;
        }

        await voicePlayer.seekTo(0);
        voicePlayer.play();
    };

    const deleteVoiceNote = () => {
        if (isPlayingVoiceNote) {
            voicePlayer.pause();
        }

        setVoiceNoteUri(null);
        setVoiceNoteDuration(0);
    };

    useEffect(() => {
        if (voicePlayerStatus.didJustFinish) {
            voicePlayer.seekTo(0);
        }
    }, [voicePlayer, voicePlayerStatus.didJustFinish]);

    useEffect(() => {
        scrollRef.current?.scrollToPosition?.(0, 0, false);
        scrollRef.current?.scrollTo?.({ y: 0, animated: false });
    }, [currentStep]);

    if (!draft.ready) return (
        <View className="flex-1 items-center justify-center bg-white">
            {draft.error ? <Text className="px-6 text-sm text-red-600">{draft.error}</Text> : <ActivityIndicator color="#4A43EC" />}
        </View>
    );

    return (
        <View className="flex-1 bg-[#F8F9FE]">
            <StatusBar barStyle="light-content" />
            <View className="flex-1">
                <SafeAreaView className="bg-[#4A43EC]" edges={["top"]}>
                    <View className="bg-[#4A43EC] px-5 pb-8">
                        <View className="mt-2 mb-8 flex-row items-center justify-between">
                            <TouchableOpacity
                                activeOpacity={0.78}
                                onPress={currentStep > 0 ? prevStep : handleClose}
                                className="p-1"
                            >
                                <Ionicons name="arrow-back" size={20} color="white" />
                            </TouchableOpacity>
                            <Text className="flex-1 text-center text-base font-lato-bold text-white">
                                Add New Project Lead
                            </Text>
                            <View style={{ width: 20 }} />
                        </View>

                        <View className="mt-2 flex-row items-start justify-between">
                            {steps.map((step, index) => {
                                const active = index === currentStep;

                                return (
                                    <TouchableOpacity
                                        onPress={() => { setCurrentStep(index); setStepError(""); }}
                                        disabled={index > furthestStep || index === currentStep || saving}
                                        accessibilityRole="button"
                                        accessibilityLabel={`Go to ${step}`}
                                        key={step}
                                        className="items-center"
                                        style={{ width: (width - 40) / steps.length }}
                                    >
                                        <View
                                            className={`mb-1.5 h-7 w-7 items-center justify-center rounded-full ${
                                                active ? "bg-white" : "border border-white/40 bg-transparent"
                                            }`}
                                        >
                                            <Text
                                                className={`text-xs font-lato-bold ${
                                                    active ? "text-[#4A43EC]" : "text-white/60"
                                                }`}
                                            >
                                                {index + 1}
                                            </Text>
                                        </View>
                                        <Text
                                            className={`text-center text-[8px] font-lato ${
                                                active ? "text-white" : "text-white/60"
                                            }`}
                                            numberOfLines={1}
                                        >
                                            {step.replace(/^\d\s*/, "")}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    </View>
                </SafeAreaView>

                <View className="-mt-5 flex-1 overflow-hidden rounded-t-[20px] bg-white">
                    <KeyboardAwareScrollView
                        innerRef={(ref) => {
                            scrollRef.current = ref;
                        }}
                        className="flex-1 px-5 pt-6"
                        showsVerticalScrollIndicator={false}
                        contentContainerStyle={{
                            paddingBottom:
                                Platform.OS === "android"
                                    ? ANDROID_CONTENT_BOTTOM_PADDING
                                    : IOS_CONTENT_BOTTOM_PADDING,
                            flexGrow: 1,
                        }}
                        keyboardShouldPersistTaps="always"
                        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
                        enableOnAndroid
                        extraScrollHeight={
                            Platform.OS === "android" ? ANDROID_KEYBOARD_EXTRA_SCROLL : IOS_KEYBOARD_EXTRA_SCROLL
                        }
                        extraHeight={
                            Platform.OS === "android" ? ANDROID_KEYBOARD_EXTRA_HEIGHT : IOS_KEYBOARD_EXTRA_HEIGHT
                        }
                        viewIsInsideTabBar={Platform.OS === "android"}
                        enableAutomaticScroll
                        keyboardOpeningTime={Platform.OS === "android" ? 0 : 250}
                        enableResetScrollToCoords={false}
                        nestedScrollEnabled={Platform.OS === "android"}
                        scrollEnabled
                    >
                    <Text className={`mb-3 text-[10px] font-lato ${draft.error ? 'text-red-600' : 'text-gray-500'}`}>
                        {draft.error || 'Draft saved automatically on this device'}
                    </Text>
                    {stepError ? (
                        <View className="mb-4 flex-row items-start rounded-xl border border-red-200 bg-red-50 px-3 py-3">
                            <Ionicons name="alert-circle" size={18} color="#DC2626" style={{ marginTop: 1 }} />
                            <Text className="ml-2 flex-1 text-[12px] leading-5 text-red-700 font-lato-bold">
                                {stepError}
                            </Text>
                        </View>
                    ) : null}

                    {/* Step 1: Basic Project Info */}
                    {currentStep === 0 && (
                        <View className="gap-6">
                            <Text className="text-base font-lato-bold text-black">
                                Step 1: Basic Project Info
                            </Text>

                            <Field
                                label="Project Name *"
                                placeholder="e.g. Skyline Residency"
                                value={form.projectName}
                                onChangeText={setField("projectName")}
                                containerClassName="mb-4"
                            />

                            <Field
                                label="Builder / Marketing Name *"
                                placeholder="e.g. Shree Developers"
                                value={form.builderName}
                                onChangeText={setField("builderName")}
                                containerClassName="mb-4"
                            />

                            <View className="mb-4">
                                <Text className="mb-1.5 text-xs font-lato-bold text-black">3rd person phone (optional)</Text>
                                <View className="h-12 flex-row items-center rounded-xl border border-gray-200 bg-white px-4">
                                    <Text className="mr-2 border-r border-gray-200 pr-3 text-[13px] font-lato-bold text-gray-700">+91</Text>
                                    <TextInput value={form.otherNumber} onChangeText={(value) => setField("otherNumber")(value.replace(/\D/g, "").slice(0, 10))}
                                        placeholder="eg. 7867986757" placeholderTextColor="#9CA3AF" keyboardType="phone-pad" maxLength={10}
                                        className="flex-1 text-[13px] font-lato text-gray-800"
                                        style={{ paddingVertical: 0, textAlignVertical: "center", includeFontPadding: false }} />
                                </View>
                                <Text className="mt-1.5 text-[11px] font-lato text-gray-500">For reference only. No OTP verification required.</Text>
                            </View>
                            {selectedTypes.length > 0 && (
                                <View className="mb-2">
                                    <Text className="text-xs font-lato-bold text-black mb-2">Added Property Types ({selectedTypes.length})</Text>
                                    {selectedTypes.map((item) => {
                                        const typeIcon = subTypesData[item.category]?.find(t => t.id === item.projectType)?.image;
                                        return (
                                            <View key={item.id} className="bg-[#F8F9FE] border border-gray-100 rounded-xl px-4 py-2.5 flex-row justify-between items-center mb-2">
                                                <View className="flex-row items-center flex-1">
                                                    <View className="w-10 h-10 bg-white rounded-xl items-center justify-center mr-3 border border-gray-50">
                                                        {typeIcon && <Image source={typeIcon} className="w-6 h-6" resizeMode="contain" />}
                                                    </View>
                                                    <View className="justify-center">
                                                        <Text className="font-lato-bold text-black text-[12px] leading-tight">
                                                            {item.projectType} {item.subType ? `(${item.subType})` : ''}
                                                        </Text>
                                                        <Text className="text-[10px] text-[#4A43EC] font-lato-bold uppercase mt-0.5 leading-tight">
                                                            {item.category}
                                                        </Text>
                                                    </View>
                                                </View>
                                                <TouchableOpacity onPress={() => setSelectedTypes(prev => prev.filter(t => t.id !== item.id))} className="p-1">
                                                    <Ionicons name="trash-outline" size={16} color="#EF4444" />
                                                </TouchableOpacity>
                                            </View>
                                        );
                                    })}
                                </View>
                            )}

                            <Text className="text-xs font-lato-bold text-black">Property Category *</Text>
                            <View className="flex-row justify-between">
                                {mainTypes.map((item) => (
                                    <CategoryImageCard
                                        key={item.id}
                                        item={item}
                                        active={category === item.id}
                                        onPress={() => selectCategory(item.id)}
                                    />
                                ))}
                            </View>

                            <Text className="text-sm font-lato-bold text-black">Property Type *</Text>
                            <ScrollView
                                horizontal
                                showsHorizontalScrollIndicator={false}
                                className="flex-row"
                            >
                                {visibleProjectTypes.map((item) => (
                                    <TypeImageCard
                                        key={item.id}
                                        item={item}
                                        active={projectType === item.id}
                                        onPress={() => selectProjectType(item.id)}
                                    />
                                ))}
                            </ScrollView>

                            <SubTypeDropdown
                                propertyType={projectType}
                                subType={subType}
                                open={showSubTypeDropdown}
                                onToggle={() => setShowSubTypeDropdown((open) => !open)}
                                onSelect={selectSubType}
                            />

                            {Boolean(projectType && (!subTypeOptions[projectType] || subType)) && (
                                <TouchableOpacity
                                    activeOpacity={0.8}
                                    onPress={handleAddPropertyType}
                                    className="items-center justify-center rounded-xl bg-[#4A43EC]/10 border border-[#4A43EC]/20 py-3 mt-1 mb-2"
                                >
                                    <Text className="text-xs font-lato-bold text-[#4A43EC]">
                                        + Add Property Type
                                    </Text>
                                </TouchableOpacity>
                            )}

                            <TouchableOpacity
                                activeOpacity={0.86}
                                onPress={nextStep}
                                className="items-center rounded-xl bg-[#4A43EC] py-4"
                            >
                                <Text className="text-sm font-lato-bold text-white">
                                    Next: Location Info {"\u2192"}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    )}

                    {/* Step 2: Location Info */}
                    {currentStep === 1 && (
                        <View className="gap-6">
                            <Text className="text-base font-lato-bold text-black">
                                Step 2: Location Info
                            </Text>

                            <View className="mb-4 flex-row" style={{ columnGap: 10 }}>
                                <Field
                                    label="City"
                                    placeholder="Indore"
                                    value={form.city}
                                    onChangeText={setField("city")}
                                    containerClassName="flex-1"
                                />
                                <Field
                                    label="Area"
                                    placeholder="Vijay Nagar"
                                    value={form.area}
                                    onChangeText={setField("area")}
                                    containerClassName="flex-1"
                                />
                            </View>

                            <View className="mb-4 flex-row" style={{ columnGap: 10 }}>
                                <Field
                                    label="State"
                                    placeholder="Madhya Pradesh"
                                    value={form.state}
                                    onChangeText={setField("state")}
                                    containerClassName="flex-1"
                                />
                                <Field
                                    label="Pincode"
                                    placeholder="452010"
                                    value={form.pincode}
                                    onChangeText={setField("pincode")}
                                    containerClassName="flex-1"
                                    keyboardType="numeric"
                                />
                            </View>

                            <Field
                                label="Colony / Landmark"
                                placeholder="Near MR-9 Flyover"
                                value={form.colony}
                                onChangeText={setField("colony")}
                                containerClassName="mb-4"
                            />

                            <Field
                                label="Full Address"
                                placeholder="Enter full address"
                                value={form.fullAddress}
                                onChangeText={setField("fullAddress")}
                                containerClassName="mb-4"
                            />

                            <TouchableOpacity
                                activeOpacity={0.8}
                                onPress={() => setMapPickerVisible(true)}
                                className="h-12 flex-row items-center justify-center rounded-2xl border border-dashed border-[#4A43EC]/30 bg-[#F4F7FF]"
                            >
                                <Ionicons name="map-outline" size={20} color="#4A43EC" />
                                <Text className="ml-2 text-xs font-lato-bold text-[#4A43EC]">
                                    Choose Location on Map
                                </Text>
                            </TouchableOpacity>

                            {pickedCoordinate ? (
                                <View className="rounded-2xl border border-[#DDE2FF] bg-[#F8F9FF] px-4 py-3">
                                    <View className="flex-row items-center">
                                        <Ionicons name="location" size={20} color="#4A43EC" />
                                        <View className="ml-3 flex-1">
                                            <Text className="text-[12px] font-lato-bold text-[#312E81]">Location selected</Text>
                                            <Text className="mt-1 text-[11px] leading-4 text-gray-500" numberOfLines={2}>{form.fullAddress}</Text>
                                        </View>
                                        <TouchableOpacity onPress={() => setMapPickerVisible(true)} className="min-h-11 justify-center px-2">
                                            <Text className="text-[12px] font-lato-bold text-[#4A43EC]">Change</Text>
                                        </TouchableOpacity>
                                    </View>
                                </View>
                            ) : null}

                            <LocationMapPicker
                                visible={mapPickerVisible}
                                initialAddress={{ location: form.fullAddress, city: form.city, state: form.state, pincode: form.pincode }}
                                onClose={() => setMapPickerVisible(false)}
                                onConfirm={confirmMapAddress}
                                confirmLabel="Add this address"
                            />

                            <View className="flex-row" style={{ columnGap: 10 }}>
                                <TouchableOpacity
                                    activeOpacity={0.86}
                                    onPress={prevStep}
                                    className="flex-1 items-center justify-center rounded-xl bg-gray-100 py-4"
                                >
                                    <Text className="text-sm font-lato-bold text-gray-700">
                                        {"\u2190"} Back
                                    </Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    activeOpacity={0.86}
                                    onPress={nextStep}
                                    className="flex-[2] items-center justify-center rounded-xl bg-[#4A43EC] py-4"
                                >
                                    <Text className="text-sm font-lato-bold text-white">
                                        Next: Stage {"\u2192"}
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    )}

                    {/* Step 3: Current Lead Stage */}
                    {currentStep === 2 && (
                        <View className="gap-5">
                            <Text className="text-base font-lato-bold text-black">
                                Step 3: Current Lead Stage
                            </Text>
                            <Text className="text-[11px] text-gray-400">
                                What is the current stage of this project?
                            </Text>

                            {leadStages.map((stage) => (
                                <RadioOption
                                    key={stage}
                                    label={stage}
                                    selected={leadStage === stage}
                                    onPress={() => setLeadStage(stage)}
                                />
                            ))}

                            <View className="mt-2 flex-row" style={{ columnGap: 10 }}>
                                <TouchableOpacity
                                    activeOpacity={0.86}
                                    onPress={prevStep}
                                    className="flex-1 items-center justify-center rounded-xl bg-gray-100 py-4"
                                >
                                    <Text className="text-sm font-lato-bold text-gray-700">
                                        {"\u2190"} Back
                                    </Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    activeOpacity={0.86}
                                    onPress={nextStep}
                                    className="flex-[2] items-center justify-center rounded-xl bg-[#4A43EC] py-4"
                                >
                                    <Text className="text-sm font-lato-bold text-white">
                                        Next: Notes {"\u2192"}
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    )}

                    {/* Step 4: First Interaction Notes */}
                    {currentStep === 3 && (
                        <View className="gap-5">
                            <Text className="text-base font-lato-bold text-black">
                                Step 4: First Interaction Notes
                            </Text>

                            <Text className="text-xs font-lato-bold text-black">Interaction Type</Text>
                            <View className="flex-row flex-wrap">
                                {interactionTypes.map((item) => (
                                    <Chip
                                        key={item}
                                        label={item}
                                        active={interactionType === item}
                                        onPress={() => setInteractionType(item)}
                                    />
                                ))}
                            </View>

                            <View>
                                <Text className="mb-1.5 text-xs font-lato-bold text-black">
                                    What did the builder say?
                                </Text>
                                <View className="min-h-[100px] rounded-xl border border-gray-200 bg-white px-4 py-3">
                                    <TextInput
                                        value={form.builderNotes}
                                        onChangeText={setField("builderNotes")}
                                        placeholder="e.g. Builder said partner is out of station. Need to call again on Monday."
                                        placeholderTextColor="#9CA3AF"
                                        multiline
                                        textAlignVertical="top"
                                        className="text-[13px] font-lato text-gray-800"
                                    />
                                </View>
                            </View>

                            <View>
                                <Text className="mb-1.5 text-xs font-lato-bold text-black">
                                    Next Follow-up Date & Time
                                </Text>
                                <TouchableOpacity
                                    activeOpacity={0.8}
                                    onPress={toggleFollowUpPicker}
                                    className="h-12 flex-row items-center justify-between rounded-xl border border-gray-200 bg-white px-4"
                                >
                                    <Text className={`text-[13px] font-lato ${form.followUpDate ? "text-gray-800" : "text-gray-400"}`}>
                                        {form.followUpDate || "Select date & time"}
                                    </Text>
                                    <Ionicons
                                        name={followUpPickerOpen ? "chevron-up" : "chevron-down"}
                                        size={20}
                                        color="#9CA3AF"
                                    />
                                </TouchableOpacity>

                                {followUpPickerOpen && (
                                    <View className="mt-2 rounded-xl border border-gray-200 bg-[#F8F9FE] p-3">
                                        <View className="mb-3 flex-row items-center justify-between">
                                            <Text className="text-[13px] font-lato-bold text-[#374151]">
                                                {followUpPickerStep === "date" ? "Select date" : "Select time"}
                                            </Text>
                                            {followUpPickerStep === "time" && (
                                                <TouchableOpacity
                                                    activeOpacity={0.75}
                                                    onPress={() => setFollowUpPickerStep("date")}
                                                    className="flex-row items-center"
                                                >
                                                    <Ionicons name="chevron-back" size={16} color="#4A43EC" />
                                                    <Text className="text-[12px] font-lato-bold text-[#4A43EC]">
                                                        Date
                                                    </Text>
                                                </TouchableOpacity>
                                            )}
                                        </View>

                                        {followUpPickerStep === "date" ? (
                                            <View className="flex-row flex-wrap justify-between">
                                                {followUpDateOptions.map((dateOption) => (
                                                    <TouchableOpacity
                                                        key={dateOption.id}
                                                        activeOpacity={0.82}
                                                        onPress={() => selectFollowUpDate(dateOption)}
                                                        className="mb-2 h-[52px] justify-center rounded-[10px] border bg-white px-3"
                                                        style={{
                                                            borderColor:
                                                                selectedFollowUpDate?.id === dateOption.id
                                                                    ? "#4A43EC"
                                                                    : "#E5E7EB",
                                                            width: "48%",
                                                        }}
                                                    >
                                                        <Text className="text-[13px] font-lato-bold text-[#111827]">
                                                            {dateOption.label}
                                                        </Text>
                                                        <Text className="mt-0.5 text-[11px] text-[#8B8D95]">
                                                            {dateOption.value}
                                                        </Text>
                                                    </TouchableOpacity>
                                                ))}
                                            </View>
                                        ) : (
                                            <View>
                                                <Text className="mb-2 text-[12px] font-lato text-[#8B8D95]">
                                                    {selectedFollowUpDate?.value}
                                                </Text>
                                                <View className="flex-row flex-wrap justify-between">
                                                    {followUpTimeOptions.map((timeOption) => (
                                                        <TouchableOpacity
                                                            key={timeOption}
                                                            activeOpacity={0.82}
                                                            onPress={() => selectFollowUpTime(timeOption)}
                                                            className="mb-2 h-[38px] items-center justify-center rounded-[10px] border border-[#E5E7EB] bg-white"
                                                            style={{ width: "31%" }}
                                                        >
                                                            <Text className="text-[12px] font-lato-bold text-[#374151]">
                                                                {timeOption}
                                                            </Text>
                                                        </TouchableOpacity>
                                                    ))}
                                                </View>
                                            </View>
                                        )}
                                    </View>
                                )}
                            </View>

                            <Text className="text-xs font-lato-bold text-black">Priority</Text>
                            <View className="flex-row" style={{ columnGap: 10 }}>
                                {priorities.map((item) => (
                                    <PriorityChip
                                        key={item}
                                        label={item}
                                        active={priority === item}
                                        onPress={() => setPriority(item)}
                                    />
                                ))}
                            </View>

                            <View className="rounded-xl border border-gray-200 bg-[#F8F9FE] p-2.5">
                                <TouchableOpacity
                                    activeOpacity={0.8}
                                    onPress={toggleVoiceRecording}
                                    className={`h-[46px] flex-row items-center justify-center rounded-xl ${
                                        isRecordingVoiceNote ? "bg-[#FEE2E2]" : "bg-white"
                                    }`}
                                >
                                    <MaterialCommunityIcons
                                        name={isRecordingVoiceNote ? "stop-circle" : "microphone"}
                                        size={22}
                                        color={isRecordingVoiceNote ? "#EF4444" : "#4A43EC"}
                                    />
                                    <Text
                                        className={`ml-2 text-[13px] font-lato-bold ${
                                            isRecordingVoiceNote ? "text-[#EF4444]" : "text-[#374151]"
                                        }`}
                                    >
                                        {isRecordingVoiceNote ? "Stop Recording" : "Add Voice Note"}
                                    </Text>
                                    <Text className="ml-2 text-[13px] text-[#9CA3AF]">
                                        {isRecordingVoiceNote
                                            ? formatDuration(recorderState.durationMillis)
                                            : voiceNoteUri
                                              ? "Recorded"
                                              : "Tap to record"}
                                    </Text>
                                </TouchableOpacity>

                                {voiceNoteUri && !isRecordingVoiceNote && (
                                    <View className="mt-2 flex-row items-center">
                                        <TouchableOpacity
                                            activeOpacity={0.82}
                                            onPress={toggleVoicePlayback}
                                            className="h-9 w-9 items-center justify-center rounded-full bg-[#4A43EC]"
                                        >
                                            <Ionicons
                                                name={isPlayingVoiceNote ? "pause" : "play"}
                                                size={17}
                                                color="#FFFFFF"
                                            />
                                        </TouchableOpacity>
                                        <View className="mx-3 h-2 flex-1 overflow-hidden rounded-full bg-[#E5E7EB]">
                                            <View
                                                className="h-2 rounded-full bg-[#4A43EC]"
                                                style={{
                                                    width: `${
                                                        voicePlayerStatus.duration
                                                            ? Math.min(
                                                                  (voicePlayerStatus.currentTime /
                                                                      voicePlayerStatus.duration) *
                                                                      100,
                                                                  100
                                                              )
                                                            : 0
                                                    }%`,
                                                }}
                                            />
                                        </View>
                                        <Text className="mr-3 text-[12px] font-lato text-[#6B7280]">
                                            {formatDuration(voiceNoteDuration)}
                                        </Text>
                                        <TouchableOpacity
                                            activeOpacity={0.82}
                                            onPress={deleteVoiceNote}
                                            className="h-9 w-9 items-center justify-center rounded-full bg-[#F3F4F6]"
                                        >
                                            <Ionicons name="trash-outline" size={17} color="#EF4444" />
                                        </TouchableOpacity>
                                    </View>
                                )}
                            </View>

                            <View className="flex-row" style={{ columnGap: 10 }}>
                                <TouchableOpacity
                                    activeOpacity={0.86}
                                    onPress={prevStep}
                                    className="flex-1 items-center justify-center rounded-xl bg-gray-100 py-4"
                                >
                                    <Text className="text-sm font-lato-bold text-gray-700">
                                        {"\u2190"} Back
                                    </Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    activeOpacity={0.86}
                                    onPress={handleSave}
                                    disabled={saving}
                                    accessibilityState={{ disabled: saving }}
                                    className="flex-[2] flex-row items-center justify-center rounded-xl bg-[#4A43EC] py-4"
                                    style={saving ? { opacity: 0.5 } : null}
                                >
                                    <Ionicons name={saving ? "hourglass-outline" : "checkmark"} size={18} color="#FFFFFF" />
                                    <Text className="ml-1 text-sm font-lato-bold text-white">
                                        {saving ? "Saving..." : "Save Lead"}
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    )}
                    </KeyboardAwareScrollView>
                </View>
            </View>


        </View>
    );
}
