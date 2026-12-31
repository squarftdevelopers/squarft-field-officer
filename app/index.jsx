import { Redirect } from "expo-router";
import { useSelector } from "react-redux";

export default function Index() {
    const { authChecked, isLoggedIn, branchId } = useSelector(state => state.auth);
    if (!authChecked) return null;
    if (!isLoggedIn) return <Redirect href="/(auth)/login" />;
    if (!branchId) return <Redirect href="/(auth)/location-permission" />;
    return <Redirect href="/(tabs)/home" />;
}
