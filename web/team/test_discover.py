"""discover.py's parsers (no devices, no network). Run from web/:  py -3.13 -m unittest team.test_discover -v"""
import socket
import struct
import unittest

from team.discover import parse_lsusb, parse_bluetoothctl, parse_pnp, mdns_query, parse_mdns, _qname, without_plumbing


class DiscoverTest(unittest.TestCase):
    def test_lsusb(self):
        text = ('Bus 001 Device 001: ID 1d6b:0002 Linux Foundation 2.0 root hub\n'
                'Bus 001 Device 004: ID 303a:1001 Espressif USB JTAG/serial debug unit\n')
        self.assertEqual(parse_lsusb(text), [{'id': '303a:1001', 'name': 'Espressif USB JTAG/serial debug unit'}])

    def test_bluetoothctl(self):
        self.assertEqual(parse_bluetoothctl('Device 41:42:5B:2F:3A:10 Vanten Speaker\nnot a device\n'),
                         [{'id': '41:42:5B:2F:3A:10', 'name': 'Vanten Speaker'}])

    def test_pnp(self):
        self.assertEqual(parse_pnp('EMEET M0 Plus|USB\\VID_328F&PID_2013\\1\n|empty\nno bar\n'),
                         [{'id': 'USB\\VID_328F&PID_2013\\1', 'name': 'EMEET M0 Plus'}])

    def test_the_query_asks_for_services(self):
        q = mdns_query()
        self.assertEqual(struct.unpack('!HHHHHH', q[:12]), (0, 0, 1, 0, 0, 0))
        self.assertIn(b'\x09_services\x07_dns-sd\x04_udp\x05local\x00', q)

    def test_an_answer_is_read_with_name_compression(self):
        # One PTR answer (_esphomelib._tcp.local -> dial._esphomelib._tcp.local) and one A record, with a pointer.
        head = struct.pack('!HHHHHH', 0, 0x8400, 0, 2, 0, 0)
        svc = _qname('_esphomelib._tcp.local')
        ptr_target = b'\x04dial' + struct.pack('!H', 0xC000 | 12)          # "dial" + pointer to the service name
        ans1 = svc + struct.pack('!HHIH', 12, 1, 120, len(ptr_target)) + ptr_target
        host = _qname('dial.local')
        ans2 = host + struct.pack('!HHIH', 1, 1, 120, 4) + socket.inet_aton('192.168.1.50')
        got = parse_mdns(head + ans1 + ans2)
        self.assertEqual(got[0], {'type': 'service', 'name': '_esphomelib._tcp.local', 'value': 'dial._esphomelib._tcp.local'})
        self.assertEqual(got[1], {'type': 'address', 'name': 'dial.local', 'value': '192.168.1.50'})

    def test_plumbing_is_left_out(self):
        got = without_plumbing([{'name': 'Intel(R) USB 3.1 eXtensible Host Controller'}, {'name': 'USB Root Hub (USB 3.0)'},
                                {'name': 'Generic USB Hub'}, {'name': 'HID-compliant mouse'}, {'name': 'Personal Area Network Service'},
                                {'name': 'Realtek Bluetooth 5 Adapter'}, {'name': 'JLab Go Cam'}, {'name': 'Vanten Speaker'}])
        self.assertEqual([d['name'] for d in got], ['JLab Go Cam', 'Vanten Speaker'])

    def test_a_broken_packet_is_nothing(self):
        self.assertEqual(parse_mdns(b'\x00\x01'), [])
        self.assertEqual(parse_mdns(struct.pack('!HHHHHH', 0, 0, 0, 1, 0, 0) + b'\xff'), [])


if __name__ == '__main__':
    unittest.main()
