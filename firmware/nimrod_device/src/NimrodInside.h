// NimrodInside.h - what NimrodUpdate.cpp needs from NimrodDevice.cpp. For the library's own files, not for a sketch.
#pragma once
#include <Arduino.h>
#include <NetworkClientSecure.h>

namespace nimrod {
namespace inside {
String site();                       // the site's address, a copy
NetworkClientSecure &mainClient();   // the main connection (press, call): only while a MainHold is held
// The main connection, for an install's whole download: a press from the Dial's sending task waits instead of writing into
// it. It also closes the second connection, which is kept open now, so an install has its memory. Declare it before the
// HTTPClient that uses the connection: that one's destructor closes it, and has to run first.
struct MainHold { MainHold(); ~MainHold(); MainHold(const MainHold &) = delete; };
uint32_t lastPressAt();              // millis() of the last press sent; 0 for none yet
String jsonText(const String &body, const char *name);   // a text field's value, "" when it is not there
// A request with the device's key on the second connection (callAside's), one at a time whichever task asks, and that
// connection closed afterwards: a TLS session holds tens of KB, and a check-in happens every few minutes.
int askAside(const char *method, const String &path, const String &json, String &answer, uint32_t waitMs);
void updateBegin();                  // NimrodUpdate.cpp's, from begin()
}  // namespace inside
}  // namespace nimrod
