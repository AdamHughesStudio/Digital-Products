/**
 * Adds build-time settings to app.json that shouldn't live in the repository.
 *
 * GOOGLE_MAPS_ANDROID_API_KEY: Android draws maps with Google Maps, which needs an API key. Set it
 * as an EAS environment variable for the production build (EAS dashboard, project, Environment
 * variables); restrict the key in Google Cloud to the Android app (package
 * studio.adamhughes.plusfore and the app signing certificate) and to the Maps SDK for Android.
 * Without it the Android app shows "The map is coming to Android soon" instead of a map. iPhone
 * uses Apple Maps and needs no key.
 */
module.exports = ({ config }) => {
  const key = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  if (!key) return config;
  return {
    ...config,
    android: {
      ...config.android,
      config: { ...(config.android?.config ?? {}), googleMaps: { apiKey: key } },
    },
    // the running app can't see android.config (Expo keeps it out of the app), so say yes here
    extra: { ...config.extra, androidMapsKey: true },
  };
};
