// ML Kit : la caméra (codes QR) et le fond blanc (détourage) déclarent chacun leur modèle.
// On les réunit dans le manifeste de l'app pour que la fusion Android réussisse.
const { withAndroidManifest } = require('@expo/config-plugins');

const NAME = 'com.google.mlkit.vision.DEPENDENCIES';

module.exports = function withMlkitDeps(config) {
  return withAndroidManifest(config, (mod) => {
    const m = mod.modResults.manifest;
    m.$ = m.$ || {};
    m.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    const app = m.application[0];
    app['meta-data'] = (app['meta-data'] || []).filter((x) => x.$['android:name'] !== NAME);
    app['meta-data'].push({ $: { 'android:name': NAME, 'android:value': 'barcode_ui,subject_segment', 'tools:replace': 'android:value' } });
    return mod;
  });
};
