// NimrodUnits.h - THE UNITS ON A CONTROLLER'S I2C PORT: a Joystick 2, a CardKB2 keyboard, a Byte Button (8 buttons).
// 2026-12-21. Moved here out of firmware/puzzle_board so the Dial on Wi-Fi (firmware/dial_wifi) reads them with the same
// code (Mike, 2026-12-21: "the dial can keep it's original functions and act as a multicontroller").
//
// THE UNITS, from M5Stack's pages and their unit libraries (MIT), read 2026-12-20/21. All on one port (a Grove hub joins
// them, each has its own address), at 100 kHz (the joystick's driver found 400 kHz timing out):
//   Joystick 2  0x63: 0x10 X and 0x11 Y one byte each (about 128 at rest), 0x20 its button (0 = pressed).
//   CardKB2     0x5F: read one byte, no register: the ASCII of a key just pressed, 0 for none; Enter 0x0A or 0x0D,
//               Backspace 0x08, Tab 0x09, Esc (Fn+1) 0x1B. It must be in I2C mode (its factory setting).
//   Byte Button 0x47: 0x00 the 8 switches one bit each (the level at start is taken as "up"); 0x10+n brightness of
//               light n; 0x19 the lights' mode (0 = set by us); 0x20+4n light n's colour as B, G, R, 0.
// A register is read as firmware/dual_buttons does: the register written, a STOP, then the read (some of these units do
// not answer a repeated start), falling back to M5Unified's readRegister.
//
// The port is M5.Ex_I2C, begun by the sketch (the sketch knows whether its pins are free: on the AtomS3R the Puzzles'
// LED wire is the same yellow wire). A unit unplugged is noticed at its next read; one plugged in later is found within
// LOOK_MS.
//
// THE NUMBERS (Rule 1, argued; none is a setting, because nobody can tell what to set it to):
//   DEAD 12    the stick's counts either side of rest that read as rest: its rest drifts by a few counts.
//   SPAN 110   the counts from the edge of DEAD to a full push (it reads 0..255; most sticks reach about 10..245).
//   LOOK_MS 4000  how often to look for a unit not found yet: soon enough that one just plugged in seems to work, rarely
//              enough that the scan costs nothing a game notices.
#pragma once
#include <M5Unified.h>

namespace units {

static const uint32_t HZ = 100000;
static const uint8_t JOY = 0x63, KB = 0x5F, BB = 0x47;

bool read(uint8_t addr, uint8_t reg, uint8_t *out, size_t n);
bool write(uint8_t addr, uint8_t reg, const uint8_t *d, size_t n);
bool raw(uint8_t addr, uint8_t *out);   // one byte, no register (the CardKB2)

struct State {
  bool joy = false, kb = false, bb = false;   // which units answer
  float jx = 0, jy = 0;                       // the stick, -1..1, after `turn`: jx across (+ right), jy (+ toward you)
  bool joyDown = false;                       // its button
  uint8_t bbDown = 0;                         // bit n set = Byte Button n is down
  char key = 0;                               // the key pressed since the last poll, 0 for none
};
extern State now;      // this poll
extern State before;   // the poll before it
extern uint8_t turn;   // quarter turns of the stick (0..3), for however it sits
extern uint32_t bbSetups;   // counts each time a Byte Button is (re)found, so a sketch knows to send its colours again

void begin(bool allowed);   // after M5.Ex_I2C.begin(); allowed = false leaves the port alone
void poll();                // read everything; call once a frame
void look();                // look for the units not found yet (poll does this every LOOK_MS)

// (2026-12-27) THE STICK READ BY ANOTHER TASK: the Dial's USB mouse (firmware/dial_wifi/usb_mouse.h) reads the joystick
// itself, every 10 ms, so it goes on moving while the sketch's loop waits on the Wi-Fi. stickElsewhere(true), before
// begin(), makes poll() and look() leave the joystick alone (now.joy stays false), so only one task ever reads it and
// a click cannot also be sent the other way. That task calls stick(), which finds it (at most every LOOK_MS) and reads it.
// Every read, write and scan takes one lock (a recursive mutex made in begin()), so the two tasks never share the bus
// mid-transfer; look() holds it for its whole scan, the Byte Button's setup included.
struct Stick { bool here = false; float jx = 0, jy = 0; bool down = false; };
void stickElsewhere(bool on);
Stick stick();

inline bool joyPressed() { return now.joyDown && !before.joyDown; }
inline bool joyReleased() { return !now.joyDown && before.joyDown; }
inline bool bbPressed(int i) { return (now.bbDown & (1 << i)) && !(before.bbDown & (1 << i)); }
inline bool bbReleased(int i) { return !(now.bbDown & (1 << i)) && (before.bbDown & (1 << i)); }
bool bbColour(int i, uint8_t r, uint8_t g, uint8_t b);   // light n's colour (does nothing without a Byte Button)

}  // namespace units
