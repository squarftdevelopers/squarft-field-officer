const configuredApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();

if (!configuredApiBaseUrl) {
  throw new Error('EXPO_PUBLIC_API_BASE_URL is required to run the field officer app.');
}

export const API_BASE_URL = configuredApiBaseUrl.replace(/\/+$/, '');
