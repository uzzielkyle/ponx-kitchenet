import { getRandomValues } from 'expo-crypto';

// Hermes has no WebCrypto; uuid v7 and @noble need crypto.getRandomValues.
const g = globalThis as { crypto?: { getRandomValues?: unknown } };
if (!g.crypto) g.crypto = {};
if (!g.crypto.getRandomValues) g.crypto.getRandomValues = getRandomValues;
