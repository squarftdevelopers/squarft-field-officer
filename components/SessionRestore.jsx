import { useEffect } from "react";
import { authAPI, persistAuthUser, profileAPI, restoreAuthToken, restoreAuthUser } from "../services/api";
import { useDispatch } from "react-redux";
import { setLoggedIn, setKycState, setBranch, setAuthChecked } from "../store/slices/authSlice";

export default function SessionRestore() {
    const dispatch = useDispatch();

    useEffect(() => {
        const checkAuth = async () => {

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
                        if (user.branch_id) {
                            dispatch(setBranch({ id: user.branch_id, name: user.branch_name || '' }));
                        }
                        dispatch(setLoggedIn(true));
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

        };

        checkAuth();
    }, [dispatch]);

    return null;
}
