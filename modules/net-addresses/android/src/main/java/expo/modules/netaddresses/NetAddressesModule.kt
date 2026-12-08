package expo.modules.netaddresses

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.net.Inet4Address
import java.net.NetworkInterface

/**
 * Every IPv4 address of this phone, hotspot/Wi-Fi first, mobile data last.
 * expo-network only gives the active network's address, which is mobile data while the phone is a hotspot.
 */
class NetAddressesModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NetAddresses")

    AsyncFunction("getIpv4AddressesAsync") {
      val cellular = Regex("^(rmnet|ccmni|pdp|wwan|v4-rmnet).*")
      NetworkInterface.getNetworkInterfaces().toList()
        .filter { it.isUp && !it.isLoopback }
        .flatMap { nif -> nif.inetAddresses.toList().filterIsInstance<Inet4Address>().map { nif.name to it } }
        .filterNot { (_, a) -> a.isLoopbackAddress || a.isLinkLocalAddress || a.isAnyLocalAddress }
        .sortedBy { (name, _) -> if (cellular.matches(name)) 1 else 0 }
        .map { (_, a) -> a.hostAddress ?: "" }
        .filter { it.isNotEmpty() }
    }
  }
}
