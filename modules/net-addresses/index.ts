import { requireNativeModule } from 'expo';

/** Every IPv4 address of this phone, hotspot/Wi-Fi first (Android only). */
export const getIpv4AddressesAsync = (): Promise<string[]> => requireNativeModule('NetAddresses').getIpv4AddressesAsync();
