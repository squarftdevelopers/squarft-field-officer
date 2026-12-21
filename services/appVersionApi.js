const APP_NAME = "field-officer";

export async function checkAppVersion({ platform, currentVersion }) {
    const baseUrl = (process.env.EXPO_PUBLIC_API_BASE_URL || "https://api.squarft.com")
        .replace(/\/+$/, "")
        .replace(/\/api$/i, "");
    const query = new URLSearchParams({
        app: APP_NAME,
        platform,
        currentVersion,
    });
    const response = await fetch(`${baseUrl}/api/v1/app-version/check?${query.toString()}`);
    const body = await response.json();

    if (!response.ok) {
        throw new Error(body?.message || `App version check failed (${response.status})`);
    }
    if (!body?.success || typeof body.data?.updateAvailable !== "boolean") {
        throw new Error("App version check returned an invalid response");
    }

    return body.data;
}
