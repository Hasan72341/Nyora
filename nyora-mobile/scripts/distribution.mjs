import { appendFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function signingReadiness(mode, env) {
  if (!['sideload', 'apple-adhoc'].includes(mode)) throw Error('Invalid iOS distribution mode');
  const present = (names) => names.every((name) => env[name] === 'true');
  const androidReady = present(['ANDROID_KEYSTORE_B64', 'ANDROID_KEY_ALIAS',
    'ANDROID_STORE_PASSWORD', 'ANDROID_KEY_PASSWORD']);
  const iosReady = mode === 'sideload' || present(['APPLE_P12_B64', 'APPLE_P12_PASSWORD', 'APPLE_PROFILE_B64']);
  return { androidReady, iosReady, ready: androidReady && iosReady, iosDistribution: mode };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { ios } = JSON.parse(readFileSync(new URL('../distribution.json', import.meta.url)));
  const state = signingReadiness(ios, process.env);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT,
    `ready=${state.ready}\nandroid_ready=${state.androidReady}\nios_ready=${state.iosReady}\nios_distribution=${ios}\n`);
  console.log(process.argv.includes('--ready') ? String(state.ready) : JSON.stringify(state));
}
