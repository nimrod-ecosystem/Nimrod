// NimrodInside.h - what NimrodUpdate.cpp needs from NimrodDevice.cpp. For the library's own files, not for a sketch.
#pragma once
#include <Arduino.h>
#include <NetworkClientSecure.h>

namespace nimrod {
namespace inside {
String site();                       // the site's address, a copy
NetworkClientSecure &loopClient();   // the loop's connection (press, call): only from the loop
uint32_t lastPressAt();              // millis() of the last press sent; 0 for none yet
String jsonText(const String &body, const char *name);   // a text field's value, "" when it is not there
// A request with the device's key on the second connection (callAside's), one at a time whichever task asks, and that
// connection closed afterwards: a TLS session holds tens of KB, and a check-in happens every few minutes.
int askAside(const char *method, const String &path, const String &json, String &answer, uint32_t waitMs);
void updateBegin();                  // NimrodUpdate.cpp's, from begin()
}  // namespace inside
}  // namespace nimrod
