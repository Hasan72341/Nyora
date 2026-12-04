import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";
import { store } from "./device";
export async function restoreBackup(replace = false) {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ["application/json", "application/octet-stream"],
    copyToCacheDirectory: true,
  });
  if (picked.canceled) return false;
  const file = new File(picked.assets[0].uri);
  if (file.size > 25 * 1024 * 1024) throw Error("This backup is too large.");
  store.restore(await file.text(), replace);
  return true;
}
export async function exportBackup() {
  const file = new File(
    Paths.cache,
    "nyora-backup-" + new Date().toISOString().slice(0, 10) + ".json",
  );
  file.write(store.backup());
  if (!(await Sharing.isAvailableAsync()))
    throw Error("File sharing is unavailable on this device.");
  await Sharing.shareAsync(file.uri, {
    mimeType: "application/json",
    dialogTitle: "Save Nyora backup",
    UTI: "public.json",
  });
}
