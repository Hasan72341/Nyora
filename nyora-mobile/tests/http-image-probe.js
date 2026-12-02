// Point the disposable smoke build's index.js at this entry. Production uses App directly.
import React, { useEffect, useState } from 'react';
import { Image, Linking, Text, View } from 'react-native';
import { registerRootComponent } from 'expo';
import { engine } from '@nyora/engine';
import App from '../App';

function HttpImage() {
  const [file, setFile] = useState(null);
  const [message, setMessage] = useState('Requesting HTTP fixture');
  const [decoded, setDecoded] = useState(false);
  useEffect(() => {
    const url = process.env.EXPO_PUBLIC_NYORA_HTTP_PROBE_URL;
    if (!url?.startsWith('http://')) {
      setMessage('Missing HTTP fixture URL');
      return;
    }
    engine
      .downloadImage('data:mangadex', url, {})
      .then((uri) => {
        if (!uri.startsWith('file://')) throw Error('Expected a local SDK image URI');
        setFile(uri);
      })
      .catch((error) => setMessage(String(error)));
  }, []);
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 30 }}>
      {file && (
        <Image
          source={{ uri: file }}
          resizeMode="contain"
          style={{ width: 240, height: 240 }}
          onLoad={({ nativeEvent: { source } }) => {
            if (source.width > 0 && source.height > 0) {
              setMessage('HTTP image decoded');
              setDecoded(true);
            }
          }}
          onError={(e) => setMessage(e.nativeEvent.error)}
        />
      )}
      <Text testID={decoded ? 'http-image-loaded' : undefined}>{message}</Text>
    </View>
  );
}

function SmokeApp() {
  const [probe, setProbe] = useState(false);
  useEffect(() => {
    const select = (url) => setProbe(url === 'nyora-mobile://http-image-probe');
    const subscription = Linking.addEventListener('url', (event) => select(event.url));
    Linking.getInitialURL().then(select);
    return () => subscription.remove();
  }, []);
  return probe ? <HttpImage /> : <App />;
}

registerRootComponent(SmokeApp);
