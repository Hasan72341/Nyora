import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { File } from "expo-file-system";
import { credentials } from "./services";
import { store } from "./device";
import { engine } from "./engine";
import { WebView } from "react-native-webview";
import type { ReaderPreferences } from "./parity";
import { failure } from "./ui";
const bridge = "https://web.nyora.xyz/mobile-ai.html";
export function AIPage({
  uri,
  sourceId,
  chapterLanguage,
  title,
  preferences,
  ocr,
  onText,
  onStatus,
  fit,
}: {
  uri: string;
  sourceId: string;
  chapterLanguage?: string;
  title: string;
  preferences: ReaderPreferences;
  ocr: boolean;
  onText: (text: string) => void;
  onStatus: (status: string) => void;
  fit: "contain" | "fill";
}) {
  const view = useRef<WebView<object>>(null),
    [ready, setReady] = useState(false),
    [visible, setVisible] = useState(false),
    generation = useRef(0),
    sent = useRef("");
  const callbacks = useRef({ onText, onStatus });
  callbacks.current = { onText, onStatus };
  const options = JSON.stringify({
    aiProvider: store.preferences.aiProvider,
    aiEndpoint: store.preferences.aiEndpoint,
    aiModel: store.preferences.aiModel,
    aiFandom: store.preferences.aiFandom,
    translate: preferences.translate,
    colorize: preferences.colorize,
    source: preferences.translateFrom,
    target: preferences.translateTo,
    lettering: preferences.lettering,
    contrast: preferences.contrast,
    saturation: preferences.saturation,
    hue: preferences.hue,
    ocr,
    fit,
  });
  useEffect(() => {
    if (!ready) return;
    let live = true;
    const id = String(++generation.current);
    setVisible(false);
    callbacks.current.onStatus("Preparing page tools…");
    (async () => {
      const file = new File(uri);
      if (file.size > 25 * 1024 * 1024)
        throw Error("This page is too large for experimental processing.");
      const data = await file.base64();
      const parsed = JSON.parse(options);
      const apiKey = parsed.translate
        ? await credentials.get("nyora.ai-key")
        : "";
      parsed.ai = {
        provider: parsed.aiProvider,
        endpoint: parsed.aiEndpoint,
        model: parsed.aiModel,
        fandom: parsed.aiFandom,
        apiKey: apiKey || "",
      };
      if (parsed.source === "auto") {
        const catalogue = await engine.catalogue(),
          lang = catalogue.entries.find((s) => s.id === sourceId)?.lang;
        parsed.source = [
          chapterLanguage,
          lang,
          store.preferences.lang,
          "ja",
        ].find((value) => ["ja", "ko", "zh", "en"].includes(value || ""));
      }
      if (!live) return;
      const mime = data.startsWith("iVBOR")
        ? "image/png"
        : data.startsWith("UklGR")
          ? "image/webp"
          : data.startsWith("R0lG")
            ? "image/gif"
            : "image/jpeg";
      sent.current = id;
      view.current?.postMessage(
        JSON.stringify({
          version: 1,
          id,
          type: "process",
          image: "data:" + mime + ";base64," + data,
          title,
          options: parsed,
        }),
      );
    })().catch((e) => {
      if (live) callbacks.current.onStatus(failure(e));
    });
    return () => {
      live = false;
      sent.current = "";
      view.current?.postMessage(
        JSON.stringify({ version: 1, type: "cancel", id }),
      );
    };
  }, [uri, title, options, ready, sourceId, chapterLanguage]);
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { opacity: visible ? 1 : 0 }]}
    >
      <WebView<object>
        ref={view}
        source={{ uri: bridge }}
        style={{ backgroundColor: "transparent" }}
        originWhitelist={["https://web.nyora.xyz"]}
        onShouldStartLoadWithRequest={(r) =>
          r.url === bridge || r.url === "about:blank"
        }
        javaScriptCanOpenWindowsAutomatically={false}
        setSupportMultipleWindows={false}
        onMessage={(event) => {
          if (event.nativeEvent.url !== bridge) return;
          try {
            const m = JSON.parse(event.nativeEvent.data);
            if (m.version !== 1) return;
            if (m.type === "ready") {
              setReady(true);
              return;
            }
            if (m.id !== sent.current) return;
            if (m.type === "status")
              callbacks.current.onStatus(String(m.message || ""));
            if (m.type === "display") setVisible(true);
            if (m.type === "text")
              callbacks.current.onText(String(m.text || ""));
            if (m.type === "error") {
              setVisible(false);
              callbacks.current.onStatus(
                String(m.message || "Page tools failed."),
              );
            }
          } catch {
            /* reject malformed worker messages */
          }
        }}
        onError={() => {
          setVisible(false);
          callbacks.current.onStatus(
            "Page tools could not load. The original page is available.",
          );
        }}
        onContentProcessDidTerminate={() => {
          setReady(false);
          setVisible(false);
          callbacks.current.onStatus(
            "Page tools stopped. Turn the feature off and on to retry.",
          );
        }}
      />
    </View>
  );
}
