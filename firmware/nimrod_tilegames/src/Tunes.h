// Tunes.h - THE SITE'S OWN SONGS, ONE LINE OF NOTES EACH, for Music.h. MADE BY firmware/tools/make_tunes.py from
// web/client/rhythm_tracks.js, where they are written: change them there, and run it again.
// A letter is a note (A is middle C, and each letter after it half a step up), - goes on with the note before, and . is a
// rest; eight to a bar, half a beat each. `order`: the parts as they are played, by number.
#pragma once
#include <stdint.h>

namespace tilegames {

struct Song { const char *title; uint8_t bpm; const char *parts[6]; const char *order; uint16_t notes; };

const int SONG_COUNT = 7;
const Song SONGS[SONG_COUNT] = {
  {"Lantern Street", 96, {"J...E...F...M--.", "J.M.Q.O.M.J.F--.H.M.Q.T.O---..L.", "J.M.R.Q.O.L.H.O.Q.T.L.Q.M---J...", "R.QRV.R.Q.OQT.Q.O.LOT.O.M.L.J--.", "J.F.M...J-----.."},
   "01123134", 97},
  {"Paper Rockets", 122, {"M...H...O...T...", "Q.QT.QM.O.OT.OL.M.MQ.MJ.J.M.R--.", "R.V.R.M.T.L.O.T.Q.T.Q.M.J---M.Q.", "TQMQT.M.VRMRV.M.TOLOT.L.M.Q.T--.", "Q---M...R---J...", "J.M.R...M-----.."},
   "01123412335", 159},
  {"Night Train Home", 140, {"O...J...O...R...", "O.ROJ.O.O.ROK.O.M.RMJ.M.Q.TQM.Q.", "T--.K.O.R--.J.O.O.R.K.R.Q.N.J--.", "V.ROR.V.T.QMQ.T.R.OKO.R.QNJNQ--.", "O---R...Q---T...", "O.J.R.J.O-----.."},
   "01123142335", 159},
  {"Cloud Harbor", 72, {"O---L...M---H...", "L.O.T--.Q--.L...M.Q.T--.S--.O...", "T--.Q.L.S--.O.L.Q.O.M--.O---L...", "Q.T.M.Q.O.S.V--.S.O.L.O.Q---H.L.", "Q.M.H...H-----.."},
   "01123134", 77},
  {"Pocket Robots", 108, {"O.O.J...N.N.J...", "O.SOJ.J.L.OLH.H.J.O.S.V.QNJ.Q--.", "S--.O.L.T--.O.L.Q.T.L.T.N.Q.V--.", "T.TLO.T.V.VNQ.V.S.N.J.N.O.L.S--.", "L---O...N---Q...", "Q.N.J...O-----.."},
   "01213412335", 145},
  {"Copper Canyon", 116, {"Q---L...T---Q...", "Q.T.L.Q.S.O.J--.H.M.Q.T.V--.S.O.", "L.OT.OL.J.OS.OJ.M.QV.QM.L---T.Q.", "TQMQT.Q.VSOSV.S.X.T.O.T.S.P.L--.", "Q---T...S---V...", "Q.L.T.L.Q-----.."},
   "01123142335", 148},
  {"Scrapyard Parade", 104, {"............O.H.", "H.KO.KH.J.MR.MJ.K.PT.PK.J.G.O--.", "T.TPK.P.R.RMJ.M.O.KOT.O.TROKH--.", "M.P.T.P.O.K.H.O.T--PM.P.S.V.O--.", "K---H...J---G...", "T.O.K.O.H-----.."},
   "01123412325", 155},
};
// The letters' notes, 1 octave up (make_tunes.py says why).
const uint16_t LETTER_HZ[26] = {523, 554, 587, 622, 659, 698, 740, 784, 831, 880, 932, 988, 1047, 1109, 1175, 1245, 1319, 1397, 1480, 1568, 1661, 1760, 1865, 1976, 2093, 2217};

}  // namespace tilegames
