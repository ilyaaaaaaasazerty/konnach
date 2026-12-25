// react-native-bluetooth-classic uses BuildConfig but does not enable its generation,
// which modern Android Gradle Plugin versions require. Runs after every npm install.
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'node_modules', 'react-native-bluetooth-classic', 'android', 'build.gradle');
if (fs.existsSync(file)) {
  const src = fs.readFileSync(file, 'utf8');
  if (!src.includes('buildConfig true')) {
    const marker = 'lintOptions {';
    if (!src.includes(marker)) throw new Error('patch-bluetooth: build.gradle layout changed, update this script');
    fs.writeFileSync(file, src.replace(marker, 'buildFeatures {\n        buildConfig true\n    }\n    ' + marker));
    console.log('patch-bluetooth: enabled BuildConfig for react-native-bluetooth-classic');
  }
}
