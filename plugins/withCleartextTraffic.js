const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Enables cleartext HTTP requests on Android release/preview builds
 * so Polaris mobile can talk to the local LAN FastAPI backend (http://...).
 */
module.exports = function withCleartextTraffic(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults?.manifest?.application?.[0];
    if (app) {
      app.$ = app.$ || {};
      app.$['android:usesCleartextTraffic'] = 'true';
    }
    return cfg;
  });
};
