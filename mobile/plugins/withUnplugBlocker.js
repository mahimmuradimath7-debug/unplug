const { withAndroidManifest } = require('expo/config-plugins');

function ensurePermission(manifest, name, extraAttrs = {}) {
  if (!manifest['uses-permission']) {
    manifest['uses-permission'] = [];
  }
  const exists = manifest['uses-permission'].some((p) => p.$ && p.$['android:name'] === name);
  if (!exists) {
    manifest['uses-permission'].push({
      $: { 'android:name': name, ...extraAttrs },
    });
  }
}

function withUnplugBlocker(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.$ = manifest.$ || {};
    if (!manifest.$['xmlns:tools']) {
      manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    }

    ensurePermission(manifest, 'android.permission.PACKAGE_USAGE_STATS', {
      'tools:ignore': 'ProtectedPermissions',
    });
    ensurePermission(manifest, 'android.permission.SYSTEM_ALERT_WINDOW');
    ensurePermission(manifest, 'android.permission.POST_NOTIFICATIONS');
    ensurePermission(manifest, 'android.permission.VIBRATE');

    // Allow querying user-launchable installed apps on Android 11+ (API 30+).
    manifest.queries = manifest.queries || [];
    const hasLauncherQuery = manifest.queries.some((q) =>
      (q.intent || []).some(
        (i) =>
          (i.action || []).some((a) => a.$?.['android:name'] === 'android.intent.action.MAIN') &&
          (i.category || []).some((c) => c.$?.['android:name'] === 'android.intent.category.LAUNCHER')
      )
    );
    if (!hasLauncherQuery) {
      const launcherIntent = {
        action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
        category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
      };
      if (manifest.queries[0]) {
        manifest.queries[0].intent = manifest.queries[0].intent || [];
        manifest.queries[0].intent.push(launcherIntent);
      } else {
        manifest.queries.push({ intent: [launcherIntent] });
      }
    }

    const app = manifest.application?.[0];
    if (app) {
      app.service = app.service || [];
      const serviceName = 'com.unplug.blocker.UnplugAccessibilityService';
      const exists = app.service.some((s) => s.$ && s.$['android:name'] === serviceName);
      if (!exists) {
        app.service.push({
          $: {
            'android:name': serviceName,
            'android:permission': 'android.permission.BIND_ACCESSIBILITY_SERVICE',
            'android:exported': 'true',
          },
          'intent-filter': [
            {
              action: [{ $: { 'android:name': 'android.accessibilityservice.AccessibilityService' } }],
            },
          ],
          'meta-data': [
            {
              $: {
                'android:name': 'android.accessibilityservice',
                'android:resource': '@xml/unplug_accessibility_config',
              },
            },
          ],
        });
      }
    }

    return cfg;
  });
}

module.exports = withUnplugBlocker;
