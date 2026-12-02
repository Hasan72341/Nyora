const { withAppBuildGradle, withProjectBuildGradle, withAndroidManifest, withInfoPlist } = require('expo/config-plugins');
const policy = require('./network-policy');
const { readFileSync, realpathSync } = require('node:fs');
const { join, relative, sep } = require('node:path');

module.exports = function withNyoraEngine(config, { allowHttpSources = false } = {}) {
  if (allowHttpSources) {
    config = withAndroidManifest(config, project => {
      policy.android(project.modResults);
      return project;
    });
    config = withInfoPlist(config, project => {
      policy.ios(project.modResults);
      return project;
    });
  }
  const vendor = join(__dirname, 'vendor');
  const manifest = JSON.parse(readFileSync(join(vendor, 'manifest.json'), 'utf8'));
  if (manifest.apiVersion !== 1) throw Error('Nyora requires mobile engine API 1.');
  config = withProjectBuildGradle(config, project => {
    const path = relative(join(project.modRequest.projectRoot, 'android'), realpathSync(__dirname)).split(sep).join('/');
    const repo = 'allprojects { repositories { maven { url = uri(new File(rootDir, ' +
      JSON.stringify(path + '/vendor/maven') + ')) } } }';
    if (!project.modResults.contents.includes(repo)) project.modResults.contents += '\n' + repo + '\n';
    return project;
  });
  return withAppBuildGradle(config, project => {
    const desugar = 'android { compileOptions { coreLibraryDesugaringEnabled true } }\n' +
      'dependencies { coreLibraryDesugaring ' + JSON.stringify(manifest.androidDesugaring) + ' }';
    if (!project.modResults.contents.includes(desugar)) project.modResults.contents += '\n' + desugar + '\n';
    return project;
  });
};
