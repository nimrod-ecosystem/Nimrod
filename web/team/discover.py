"""discover.py - FINDING DEVICES BY THEMSELVES (note GX point 7, row 2.340; Mike: auto-detect devices where possible).

What a worker can see from where it is, listed as FOUND, NOT ADDED: adding a device to the team (and allowing it any job)
stays a person's choice (store.py: a new device is allowed no kinds). Three looks, each pure where it can be:
  * USB: what is plugged into this computer (Windows: PowerShell's Get-PnpDevice; Linux: lsusb).
  * BLUETOOTH: what this computer has paired (Windows: Get-PnpDevice -Class Bluetooth; Linux: bluetoothctl devices).
  * THE HOUSE NETWORK: mDNS, which Pis (pi400cici1.local), ESPHome devices and Home Assistant all answer: one DNS-SD
    question ("what services are here?") sent to the mDNS group, answers read for a few seconds. Standard library only.
Nothing found is sent anywhere; the list is the worker's own report to its coordinator, when asked.
"""
from __future__ import annotations

import platform
import re
import socket
import struct
import subprocess
import time

MDNS_GROUP, MDNS_PORT = '224.0.0.251', 5353
SERVICES_QUERY = '_services._dns-sd._udp.local'
# How long to listen for mDNS answers. Two seconds, argued: devices answer within a few hundred milliseconds (RFC 6762 asks
# them to delay 20-120 ms); two seconds catches a slow Pi on Wi-Fi without making the look feel stuck.
MDNS_LISTEN_S = 2.0


def _run(cmd, timeout=15) -> str:
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout).stdout
    except (OSError, subprocess.SubprocessError):
        return ''


def parse_lsusb(text: str) -> list[dict]:
    """`lsusb` lines -> [{id, name}]. PURE."""
    out = []
    for line in (text or '').splitlines():
        m = re.match(r'Bus \d+ Device \d+: ID ([0-9a-f]{4}:[0-9a-f]{4})\s*(.*)$', line.strip(), re.I)
        if m and 'root hub' not in m.group(2).lower():
            out.append({'id': m.group(1).lower(), 'name': m.group(2).strip()})
    return out


def parse_bluetoothctl(text: str) -> list[dict]:
    """`bluetoothctl devices` lines -> [{id (address), name}]. PURE."""
    out = []
    for line in (text or '').splitlines():
        m = re.match(r'Device ([0-9A-F]{2}(?::[0-9A-F]{2}){5})\s+(.*)$', line.strip(), re.I)
        if m:
            out.append({'id': m.group(1).upper(), 'name': m.group(2).strip()})
    return out


def parse_pnp(text: str) -> list[dict]:
    """PowerShell `Get-PnpDevice ... | ForEach-Object { $_.FriendlyName + '|' + $_.InstanceId }` -> [{id, name}]. PURE."""
    out = []
    for line in (text or '').splitlines():
        if '|' in line:
            name, _, iid = line.strip().partition('|')
            if name.strip() and iid.strip():
                out.append({'id': iid.strip(), 'name': name.strip()})
    return out


def usb_devices() -> list[dict]:
    if platform.system() == 'Windows':
        return parse_pnp(_run(['powershell', '-NoProfile', '-Command',
                               "Get-PnpDevice -PresentOnly -Class USB,HIDClass,AudioEndpoint,Camera -ErrorAction SilentlyContinue "
                               "| ForEach-Object { $_.FriendlyName + '|' + $_.InstanceId }"]))
    return parse_lsusb(_run(['lsusb']))


def bluetooth_devices() -> list[dict]:
    if platform.system() == 'Windows':
        return parse_pnp(_run(['powershell', '-NoProfile', '-Command',
                               "Get-PnpDevice -Class Bluetooth -ErrorAction SilentlyContinue "
                               "| ForEach-Object { $_.FriendlyName + '|' + $_.InstanceId }"]))
    return parse_bluetoothctl(_run(['bluetoothctl', 'devices']))


# ---- mDNS: one question, the answers read (RFC 6762, DNS-SD RFC 6763) ---------------------------------------------------

def _qname(name: str) -> bytes:
    return b''.join(bytes([len(p)]) + p.encode('ascii') for p in name.split('.')) + b'\x00'


def mdns_query(name: str = SERVICES_QUERY) -> bytes:
    """A one-question mDNS query for PTR records of `name`. PURE."""
    return struct.pack('!HHHHHH', 0, 0, 1, 0, 0, 0) + _qname(name) + struct.pack('!HH', 12, 1)


def _read_name(buf: bytes, i: int, depth: int = 0) -> tuple[str, int]:
    labels = []
    while True:
        if i >= len(buf) or depth > 20:
            raise ValueError('bad name')
        n = buf[i]
        if n == 0:
            return '.'.join(labels), i + 1
        if n & 0xC0 == 0xC0:
            ptr = ((n & 0x3F) << 8) | buf[i + 1]
            tail, _ = _read_name(buf, ptr, depth + 1)
            labels.append(tail)
            return '.'.join(x for x in labels if x), i + 2
        labels.append(buf[i + 1:i + 1 + n].decode('utf-8', 'replace'))
        i += 1 + n


def parse_mdns(buf: bytes) -> list[dict]:
    """The PTR, SRV and A answers of an mDNS packet -> [{type, name, value}]. PURE; a broken packet gives []."""
    try:
        _id, _flags, qd, an, ns, ar = struct.unpack('!HHHHHH', buf[:12])
        i = 12
        for _ in range(qd):
            _, i = _read_name(buf, i)
            i += 4
        out = []
        for _ in range(an + ns + ar):
            name, i = _read_name(buf, i)
            rtype, _cls, _ttl, rdlen = struct.unpack('!HHIH', buf[i:i + 10])
            i += 10
            rdata_at = i
            i += rdlen
            if rtype == 12:
                out.append({'type': 'service', 'name': name, 'value': _read_name(buf, rdata_at)[0]})
            elif rtype == 33:
                out.append({'type': 'host', 'name': name, 'value': _read_name(buf, rdata_at + 6)[0]})
            elif rtype == 1 and rdlen == 4:
                out.append({'type': 'address', 'name': name, 'value': socket.inet_ntoa(buf[rdata_at:rdata_at + 4])})
        return out
    except (struct.error, ValueError, IndexError, OSError):
        return []


def lan_address() -> str:
    """This computer's address on the house network: the one a private (RFC 1918) route leaves by, else ''."""
    for probe in ('192.168.1.1', '10.0.0.1', '172.16.0.1'):
        t = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            t.connect((probe, 9))            # no packet is sent: this only asks the system which way it would go
            ip = t.getsockname()[0]
            if ip.startswith(('192.168.', '10.')) or re.match(r'^172\.(1[6-9]|2\d|3[01])\.', ip):
                return ip
        except OSError:
            pass
        finally:
            t.close()
    return ''


# Plumbing every computer has, left out of "found": controllers, hubs, the Bluetooth stack's own services.
PLUMBING = re.compile(r'host controller|root hub|generic usb hub|usb composite device|hid-compliant|'
                      r'protocol tdi|enumerator|service$|adapter$|^bluetooth device \(|input device$', re.I)


def without_plumbing(devices: list[dict]) -> list[dict]:
    """Devices a person would recognise: drops controllers, hubs and stack services. PURE."""
    return [d for d in devices if not PLUMBING.search(d.get('name', ''))]


def mdns_look(listen_s: float = MDNS_LISTEN_S) -> list[dict]:
    """Ask the house network what services are here; [{type, name, value, from}] heard within `listen_s`."""
    found = []
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
    try:
        s.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_TTL, 255)
        # Out of the house network's own adapter: with a VPN adapter too (Tailscale), the system may send multicast there.
        lan = lan_address()
        if lan:
            s.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_IF, socket.inet_aton(lan))
        s.settimeout(0.3)
        s.bind(('', 0))
        s.sendto(mdns_query(), (MDNS_GROUP, MDNS_PORT))
        end = time.monotonic() + listen_s
        while time.monotonic() < end:
            try:
                buf, addr = s.recvfrom(9000)
            except socket.timeout:
                continue
            for r in parse_mdns(buf):
                r['from'] = addr[0]
                if r not in found:
                    found.append(r)
    except OSError:
        pass
    finally:
        s.close()
    return found


def look_around() -> dict:
    """Everything this computer can see, FOUND, NOT ADDED."""
    return {'usb': without_plumbing(usb_devices()), 'bluetooth': without_plumbing(bluetooth_devices()), 'network': mdns_look(),
            'status': 'found, not added'}


if __name__ == '__main__':
    import json
    print(json.dumps(look_around(), indent=1))
