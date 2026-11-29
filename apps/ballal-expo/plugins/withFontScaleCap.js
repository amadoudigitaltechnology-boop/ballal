// Limite l'agrandissement des textes par Android (taille de police du téléphone) à 115 %,
// pour que les écrans ne paraissent pas « zoomés » et que les boutons ne débordent pas.
const { withMainActivity } = require('@expo/config-plugins');

const CAP = '1.15f';

module.exports = function withFontScaleCap(config) {
  return withMainActivity(config, (mod) => {
    let src = mod.modResults.contents;
    if (mod.modResults.language !== 'kt' || src.includes('BALLAL_FONT_SCALE_CAP')) return mod;
    for (const imp of ['android.content.Context', 'android.content.res.Configuration']) {
      if (!src.includes(`import ${imp}`)) src = src.replace(/^(package [^\n]+\n)/, `$1\nimport ${imp}`);
    }
    const method = `
  // BALLAL_FONT_SCALE_CAP
  override fun attachBaseContext(newBase: Context) {
    val conf = Configuration(newBase.resources.configuration)
    if (conf.fontScale > ${CAP}) conf.fontScale = ${CAP}
    super.attachBaseContext(newBase.createConfigurationContext(conf))
  }
`;
    const end = src.lastIndexOf('}');
    src = src.slice(0, end) + method + src.slice(end);
    mod.modResults.contents = src;
    return mod;
  });
};
