/**
 * Radio script of level 9, OVERLAP: id -> { speaker, text, priority, expires?, repeat?, cuts? }, said through
 * radioQueue.js. The id is also the recording's file name (public/assets/audio/voice/<id>.mp3). A line with no recording
 * yet shows as text only. Lines of the three scenes are in cinematics/overlapScenes.js.
 * Plain commas and periods, no dashes.
 */
import { RADIO } from './transitLines.js';

const line = (speaker, text, priority = RADIO.story, more = {}) => Object.freeze({ speaker, text, priority, ...more });

export const OVERLAP_LINES = Object.freeze({
  l9_okafor_provost: line('CPL OKAFOR', "Officer's sidearm, out of the company armoury. The Colonel carries the same one.", RADIO.story),
  l9_nell_bags: line('NELL PRYCE', 'Forty families, Vaughn Holt, and every one of them has packed a bag.', RADIO.story),
  l9_wren_underway: line('CONTROL', 'The underways run from Block 17 to Dig Nine. The wardens stopped walking them years ago.', RADIO.story),
  l9_brandt_pairs: line('SPC BRANDT', 'They fight in pairs now, one on each side. Hit one and the other carries it. Hit both together.', RADIO.urgent),
  l9_sato_tandem: line('DR SATO', 'LONGCASE kept a survey gun down here. Two barrels. The second one was never meant for this side.', RADIO.story),
  l9_garrick_twos: line('COL GARRICK', "Fireteams by twos. Nobody fires near the families. I won't say that again.", RADIO.story),
  l9_nell_move: line('NELL PRYCE', 'Right, my lot. Hand on the shoulder in front. Nobody lets go.', RADIO.story),
  l9_okafor_house: line('CPL OKAFOR', "That's a house! Sarge, that is somebody's actual house, in the middle of the road!", RADIO.urgent, { expires: 6 }),
  l9_ines_alder: line('INES MOREAU', "They've given the storm a name. Alder. Yesterday it was a line on a chart.", RADIO.traffic),
  l9_notice_nothing: line('CIVIL NOTICE', 'Please do not enter the underways. There is nothing there for you.', RADIO.traffic),
  l9_sato_door: line('DR SATO', "Held long enough, it won't only carry you. It could hold a door. And it would burn itself out.", RADIO.story),
  l9_wren_gate: line('CONTROL', "Last gate's moving. Get them under it, Holt.", RADIO.urgent),
});
export const OVERLAP_VOICE_IDS = Object.freeze(Object.keys(OVERLAP_LINES));

/** Text only, never recorded. */
export const OVERLAP_BARKS = Object.freeze({
  pairs: Object.freeze(['Your side!', 'I have him here!', "He's in both!", 'Stay on your half!', 'The line holds, push him!']), // ASF
  broken: Object.freeze(['Link is down!', 'I lost my other half!']), // ASF
  hold: Object.freeze(['Civilians behind him! Hold fire!', 'No shot! Move, move!']), // ASF
  okafor: Object.freeze(['That is both of them, Sarge!', 'One each side. Nice and even.', 'Two for the price of one!', 'They went down together!']), // CPL OKAFOR
  families: Object.freeze(['Is that the sky?', 'Mind the little one.', 'Keep hold of my sleeve.']), // BLOCK 17
});
const SPEAKERS = Object.freeze({ pairs: 'ASF', broken: 'ASF', hold: 'ASF', okafor: 'CPL OKAFOR', families: 'BLOCK 17' });
export const barkSpeaker = (kind) => SPEAKERS[kind] ?? 'CPL OKAFOR';
/** The n-th bark of a kind, round and round, or ''. */
export const pickOverlapBark = (kind, n = 0) => {
  const list = OVERLAP_BARKS[kind];
  return list ? list[Math.abs(Math.trunc(n)) % list.length] : '';
};
