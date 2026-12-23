import { useEffect } from "react";
import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

export default function SuccessNotice({ message, onHide, duration = 2500 }) {
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => onHide?.(), duration);
    return () => clearTimeout(timer);
  }, [message, duration, onHide]);

  if (!message) return null;

  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 55, left: 20, right: 20, zIndex: 9999, alignItems: "center" }}>
      <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: "#ECFDF5", borderColor: "#A7F3D0", borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 }}>
        <Ionicons name="checkmark-circle" size={18} color="#16A34A" />
        <Text style={{ color: "#166534", marginLeft: 7, fontSize: 13 }}>{message}</Text>
      </View>
    </View>
  );
}
