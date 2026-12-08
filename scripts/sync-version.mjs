// Copies expo.version and expo.android.versionCode from app.json into android/app/build.gradle (used by `mise run release:apk`).
import { readFileSync, writeFileSync } from 'node:fs';

const { version, android } = JSON.parse(readFileSync('app.json', 'utf8')).expo;
const file = 'android/app/build.gradle';
const g = readFileSync(file, 'utf8')
	.replace(/versionCode \d+/, `versionCode ${android.versionCode}`)
	.replace(/versionName "[^"]*"/, `versionName "${version}"`);
writeFileSync(file, g);
console.log(`Version ${version} (code ${android.versionCode})`);
