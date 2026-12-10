// EAS file variables resolve to a local path on the build worker.
module.exports = ({ config }) => {
  const file = process.env.GOOGLE_SERVICES_JSON;
  if (
    !file &&
    process.env.EAS_BUILD === "true" &&
    process.env.EAS_BUILD_PLATFORM === "android" &&
    process.env.EAS_BUILD_PROFILE === "production"
  ) {
    throw new Error(
      "Configure GOOGLE_SERVICES_JSON in the production EAS environment for Android push notifications.",
    );
  }
  return file
    ? { ...config, android: { ...config.android, googleServicesFile: file } }
    : config;
};
