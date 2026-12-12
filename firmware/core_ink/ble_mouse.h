// ble_mouse.h - A BLUETOOTH MOUSE, for the Core Ink's "Bluetooth mouse" menu item (Mike, 2026-12-11: he plugged the Core
// Ink in for it). A Core Ink (an ESP32, not an S3) has no USB of its own to be a mouse on (joystick_mouse.ino's way), so it
// is Bluetooth: the ESP32 core's own BLE HID classes (BLEHIDDevice, part of the board package; nothing downloaded).
//
// OFF UNTIL CHOSEN (argued): Bluetooth costs battery and RAM beside the Wi-Fi, and a device that advertises itself as a
// mouse to every computer near it, unasked, is a surprise. FOR on by default: one step fewer. Chosen once from the menu, it
// stays on until the Core Ink restarts (the Bluetooth stack is not torn down and started again on every visit: that is the
// part of the ESP32's BLE that leaks memory), and leaving the item only stops it moving the pointer.
//
// PAIRING: the computer's own Bluetooth settings, "Add a device", "Nimrod Core Ink". No PIN (it has no keypad to type one
// on); bonded, so the computer finds it again by itself.

#pragma once
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEHIDDevice.h>
#include <BLESecurity.h>

namespace blemouse {

// A three-button mouse with a wheel: buttons (3 bits + 5 padding), X, Y, wheel, each one signed byte. Report id 1.
static const uint8_t REPORT_MAP[] = {
  0x05, 0x01, 0x09, 0x02, 0xA1, 0x01, 0x85, 0x01, 0x09, 0x01, 0xA1, 0x00,
  0x05, 0x09, 0x19, 0x01, 0x29, 0x03, 0x15, 0x00, 0x25, 0x01, 0x95, 0x03, 0x75, 0x01, 0x81, 0x02,
  0x95, 0x01, 0x75, 0x05, 0x81, 0x03,
  0x05, 0x01, 0x09, 0x30, 0x09, 0x31, 0x09, 0x38, 0x15, 0x81, 0x25, 0x7F, 0x75, 0x08, 0x95, 0x03, 0x81, 0x06,
  0xC0, 0xC0,
};

static BLEHIDDevice *hid = nullptr;
static BLECharacteristic *input = nullptr;
static volatile bool linked = false;
static uint8_t buttons = 0;

class Link : public BLEServerCallbacks {
  void onConnect(BLEServer *) override { linked = true; }
  void onDisconnect(BLEServer *s) override { linked = false; s->getAdvertising()->start(); }   // findable again
};

inline bool started() { return hid != nullptr; }
inline bool connected() { return linked; }

inline void begin(const char *name) {
  if (hid) return;
  BLEDevice::init(name);
  BLEServer *server = BLEDevice::createServer();
  server->setCallbacks(new Link());
  hid = new BLEHIDDevice(server);
  input = hid->inputReport(1);
  // manufacturer() CREATES the characteristic; manufacturer(name) only writes it, and crashes if it was never made
  // (found 2026-12-11 on Mike's Core Ink: a null semaphore in setValue, at every start).
  hid->manufacturer()->setValue("Nimrod");
  hid->pnp(0x02, 0xE502, 0xA111, 0x0210);
  hid->hidInfo(0x00, 0x02);
  BLESecurity::setAuthenticationMode(true, false, true);   // bonded, no PIN, secure connections
  BLESecurity::setCapability(ESP_IO_CAP_NONE);
  hid->reportMap((uint8_t *)REPORT_MAP, sizeof(REPORT_MAP));
  hid->startServices();
  hid->setBatteryLevel(100);
  BLEAdvertising *adv = server->getAdvertising();
  adv->setAppearance(0x03C2);   // HID mouse
  adv->addServiceUUID(hid->hidService()->getUUID());
  adv->start();
}

inline void report(int dx, int dy, int wheel) {
  if (!linked || !input) return;
  uint8_t r[4] = { buttons, (uint8_t)(int8_t)constrain(dx, -127, 127), (uint8_t)(int8_t)constrain(dy, -127, 127),
                   (uint8_t)(int8_t)constrain(wheel, -127, 127) };
  input->setValue(r, sizeof(r));
  input->notify();
}
inline void move(int dx, int dy) { if (dx || dy) report(dx, dy, 0); }
inline void scroll(int w) { if (w) report(0, 0, w); }
inline void press(bool down) {
  const uint8_t b = down ? (buttons | 1) : (buttons & ~1);
  if (b == buttons) return;
  buttons = b;
  report(0, 0, 0);
}

}  // namespace blemouse
