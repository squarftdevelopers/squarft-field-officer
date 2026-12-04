const path = require("node:path");

require("dotenv").config({ path: path.join(__dirname, ".env") });

module.exports = ({ config }) => {
  const googleMapsApiKey =
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;

  if (!googleMapsApiKey) {
    throw new Error(
      "GOOGLE_MAPS_API_KEY or EXPO_PUBLIC_GOOGLE_MAPS_API_KEY is required to build native maps.",
    );
  }

  return {
    ...config,

    plugins: [
      ...(config.plugins || []),
      "expo-asset",
      [
        "react-native-maps",
        {
          iosGoogleMapsApiKey: googleMapsApiKey,
          androidGoogleMapsApiKey: googleMapsApiKey,
        },
      ],
    ],

    extra: {
      ...config.extra,
      googleMapsApiKey,
    },
  };
};