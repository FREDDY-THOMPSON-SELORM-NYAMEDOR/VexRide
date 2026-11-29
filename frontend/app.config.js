module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    ...(process.env.GOOGLE_SERVICES_JSON_PATH
      ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON_PATH }
      : {})
  },
  ios: {
    ...config.ios,
    ...(process.env.IOS_GOOGLE_SERVICES_FILE_PATH
      ? { googleServicesFile: process.env.IOS_GOOGLE_SERVICES_FILE_PATH }
      : {})
  }
});
