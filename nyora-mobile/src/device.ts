import { openDatabaseSync } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { Repository } from './repository';
export const hash = (value: string) => bytesToHex(sha256(utf8ToBytes(value)));
export const store = new Repository(openDatabaseSync('reader.db'), hash, randomUUID);
