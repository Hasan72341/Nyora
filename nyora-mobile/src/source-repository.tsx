import React, { useEffect, useState } from "react";
import { View } from "react-native";
import type { SourceRepositoryState } from "@nyora/engine";
import { engine } from "./engine";
import { Button, Field, Loading, Words, failure, s } from "./ui";

export function SourceRepositoryPanel({ state }: { state: SourceRepositoryState }) {
  const [url, setUrl] = useState(state.url || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => setUrl(state.url || ""), [state.url]);
  async function update(action: "activate" | "refresh" | "remove") {
    setBusy(true);
    setError("");
    try { await engine.sourceRepository(action, action === "activate" ? url : undefined); }
    catch (value) { setError(failure(value)); }
    finally { setBusy(false); }
  }
  return (
    <View style={{ gap: 16 }}>
      <Words kind="title">{state.active ? "Source repository" : "Activate sources"}</Words>
      <Words>
        {state.active
          ? "Your online sources come from the repository you linked."
          : "Add a source repository link to browse and read online."}
      </Words>
      <Field id="source-repository-url" value={url} change={setUrl}
        placeholder="Catalogue JSON link" keyboardType="url"
        submit={() => { if (!busy && url.trim()) update("activate"); }} />
      <Words kind="small">Use an HTTPS catalogue JSON link. The repository must also provide blocked-sources.json beside it.</Words>
      <Button id="source-repository-activate" label={state.active ? "Use this link" : "Activate sources"}
        primary disabled={busy || !url.trim()} onPress={() => update("activate")} />
      {state.active && (
        <>
          <Words kind="small">
            {state.sourceCount} sources · Last checked {state.checkedAt ? new Date(state.checkedAt).toLocaleString() : "just now"}
          </Words>
          <View style={s.wrap}>
            <Button id="source-repository-refresh" label="Refresh sources" disabled={busy} onPress={() => update("refresh")} />
            <Button id="source-repository-remove" label="Remove repository" disabled={busy} onPress={() => update("remove")} />
          </View>
        </>
      )}
      {busy && <Loading label="Checking source repository…" />}
      {!!(error || state.warning) && <Words kind="small">{error || state.warning}</Words>}
      <Words kind="small">
        A validated copy stays on this device for offline use. Removing the repository keeps your library and downloaded chapters.
      </Words>
    </View>
  );
}
