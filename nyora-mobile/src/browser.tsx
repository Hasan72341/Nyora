import React, { useRef, useState } from "react";
import { Linking, View } from "react-native";
import { WebView } from "react-native-webview";
import { Button, Field, Problem, s, useColors } from "./ui";
export function Browser({ initialURL }: { initialURL?: string }) {
  const t = useColors(),
    view = useRef<WebView<object>>(null),
    [input, setInput] = useState(initialURL || "https://mangadex.org"),
    [url, setURL] = useState(initialURL || "https://mangadex.org"),
    [error, setError] = useState(""),
    [canBack, setCanBack] = useState(false);
  function navigate() {
    try {
      const target = new URL(
        input.includes("://") ? input : "https://" + input,
      );
      if (target.protocol !== "https:" && target.protocol !== "http:")
        throw Error();
      setError("");
      setURL(target.href);
    } catch {
      setError("Enter a valid website address.");
    }
  }
  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: 12, gap: 8 }}>
        <Field
          value={input}
          change={setInput}
          placeholder="Website address"
          submit={navigate}
        />
        <View style={s.wrap}>
          <Button compact label="Go" onPress={navigate} />
          <Button
            compact
            label="Previous page"
            disabled={!canBack}
            onPress={() => view.current?.goBack()}
          />
          <Button
            compact
            label="Reload"
            onPress={() => view.current?.reload()}
          />
          <Button
            compact
            label="Open in browser"
            onPress={() => Linking.openURL(url)}
          />
        </View>
        {!!error && <Problem message={error} />}
      </View>
      <WebView<object>
        ref={view}
        source={{ uri: url }}
        style={{ flex: 1, backgroundColor: t.paper }}
        originWhitelist={["http://*", "https://*"]}
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={(r) =>
          /^https?:\/\//.test(r.url) || r.url === "about:blank"
        }
        onNavigationStateChange={(state) => {
          setCanBack(state.canGoBack);
          if (/^https?:/.test(state.url)) setInput(state.url);
        }}
        onError={() =>
          setError(
            "The website could not be loaded. Check your connection and reload.",
          )
        }
      />
    </View>
  );
}
