import { hash } from "./hash";
import { openDatabaseSync } from "expo-sqlite";
import { randomUUID } from "expo-crypto";
import { Repository } from "./repository";
export const store = new Repository(
  openDatabaseSync("reader.db"),
  hash,
  randomUUID,
);
