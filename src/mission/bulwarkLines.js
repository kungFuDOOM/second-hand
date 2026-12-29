/**
 * Radio script of level 7, BULWARK: id -> { speaker, text, priority, expires?, repeat?, cuts? }, said through radioQueue.js.
 * The id is also the recording's file name (public/assets/audio/voice/<id>.mp3). A line with no recording yet shows as
 * text only (fx/music.js). Lines of the two scenes are in cinematics/bulwarkScenes.js.
 * Plain commas and periods, no dashes.
 */
import { RADIO } from './transitLines.js';

const line = (speaker, text, priority = RADIO.story, more = {}) => Object.freeze({ speaker, text, priority, ...more });

export const BULWARK_LINES = Object.freeze({
  l7_notice_shelter: line('CIVIL NOTICE', 'Remain in your block. The sealant is for your comfort.', RADIO.traffic, { expires: 12 }),
  l7_wren_bulwark: line('CONTROL', "That's a Bulwark. Six legs, one core, and a deck nobody walks on uninvited."),
  l7_nell_cutter: line('NELL PRYCE', 'My door cutters left a thermal lance on the terrace. Burn that muck off my door.'),
  l7_okafor_jackal: line('CPL OKAFOR', "Jackal's running, Sarge. I've got the gun. I'm still not talking about the sky."),
  l7_okafor_foam: line('CPL OKAFOR', "It's charging! Move, move!", RADIO.call, { expires: 1.2, repeat: true, cuts: true }),
  l7_okafor_legs: line('CPL OKAFOR', 'Hit the joints! The orange bits, where the leg meets the body!', RADIO.urgent),
  l7_wren_climb: line('CONTROL', "It's limping. You can't climb it from here. In 2411 there's a lantern tower right beside it.", RADIO.urgent),
  l7_ines_tower: line('INES MOREAU', 'The top lantern goes last. Nobody is up there. Why do I keep looking up there?', RADIO.traffic, { expires: 14 }),
  l7_wren_board: line('CONTROL', "It's right under you. Shift, and mind the step.", RADIO.urgent),
  l7_garrick_deck: line('COL GARRICK', 'All crew, he is on the deck. Put him down gently. But put him down.', RADIO.urgent),
  l7_okafor_core: line('CPL OKAFOR', "That's the last leg! The middle's open, Sarge! Cook it!", RADIO.urgent),
  l7_wren_ride: line('CONTROL', "Core's going. Hold on to something. Anything!", RADIO.call, { expires: 3, cuts: true }),
  l7_kneel_garrick_01: line('COL GARRICK', 'Sergeant. Hands on your head. Kneel. Nobody else gets hurt.', RADIO.call),
  l7_kneel_nell_01: line('NELL PRYCE', "Don't you kneel, Vaughn Holt.", RADIO.call),
  l7_kneel_garrick_02: line('COL GARRICK', "Kneel, son. I'm asking now.", RADIO.call, { repeat: true }),
});
export const BULWARK_VOICE_IDS = Object.freeze(Object.keys(BULWARK_LINES));

/** Text only, never recorded. */
export const BULWARK_BARKS = Object.freeze({
  foam: Object.freeze(['Foam! Off that spot!', 'Red ring, Sarge! Get out of it!', 'Another one coming down!']),
  leg: Object.freeze(["That's one! Look at it limp!", 'Joint gone!', 'She felt that!']),
  over: Object.freeze(['Under the wheels. Sorry. Not sorry.', 'Speed bump!']),
  hull: Object.freeze(["She won't take much more!", 'We are losing plates back here!']),
  asf: Object.freeze(["That's Holt! Commons, east side!", 'Hold the line, keep him off the Bulwark!', 'He was right there!', 'Breachers up!']), // ASF
  crew: Object.freeze(['Contact on deck!', 'He came out of nowhere!', 'Protect the core!']), // ASF
  freed: Object.freeze(['The door is open! Get the little ones back from it.']), // NELL PRYCE
});
/** The n-th bark of a kind, round and round, or ''. */
export const pickBulwarkBark = (kind, n = 0) => {
  const list = BULWARK_BARKS[kind];
  return list ? list[Math.abs(Math.trunc(n)) % list.length] : '';
};
