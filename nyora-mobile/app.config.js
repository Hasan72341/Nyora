module.exports = ({ config }) => {
  const value = process.env.NYORA_BUILD_NUMBER || '1';
  const number = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < 1 || number > 2147483647)
    throw new Error('Invalid native build number');
  return { ...config,
    android: { ...config.android, versionCode: number },
    ios: { ...config.ios, buildNumber: String(number) },
  };
};
