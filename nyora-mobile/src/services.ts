import * as SecureStore from "expo-secure-store";
import { store } from "./device";
import { createAccount } from "./account-service";
export const credentials = {
  get: SecureStore.getItemAsync,
  set: SecureStore.setItemAsync,
  remove: SecureStore.deleteItemAsync,
};
export const account = createAccount({
  credentials,
  snapshot: () => store.snapshotData(),
  merge: (data) => store.mergeRecords(data),
  onOwner: (owner) => store.setAccountOwner(owner),
  onClockOffset: (offset) => store.setServerClockOffset(offset),
});
