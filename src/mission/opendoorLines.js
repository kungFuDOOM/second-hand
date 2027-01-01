/**
 * Radio script of level 10, OPEN DOOR: id -> { speaker, text, priority, expires?, repeat?, cuts? }. The id is also the
 * recording's file name (public/assets/audio/voice/<id>.mp3). A line with no recording yet shows as text only. Said
 * through radioQueue.js. The lines of the two scenes are in cinematics/opendoorScenes.js. Plain commas and periods, no dashes.
 */
import { RADIO } from './transitLines.js';

const line = (speaker, text, priority = RADIO.story, more = {}) => Object.freeze({ speaker, text, priority, ...more });

export const OPENDOOR_LINES = Object.freeze({
  l10_wren_descent: line('CONTROL', "Three tiers down to Dig Nine. I'll hold the doors I can. You hold the rest."),
  l10_okafor_rear: line('CPL OKAFOR', "I've got the back of the line, Sarge. Nobody gets left."),
  l10_hart_pa: line('ADMINISTRATOR HART', 'Residents of Block 17. There is no door. Go home, and nobody will be charged.'),
  l10_wren_palisade: line('CONTROL', 'Company gun post on that landing. A Palisade. Heavy, loud, and nobody is holding it.', RADIO.urgent),
  l10_ines_gates: line('INES MOREAU', "Somebody ought to open the park gates tonight. I suppose that's me.", RADIO.traffic),
  l10_brandt_behind: line('SPC BRANDT', 'Fourth Company is below you, all of it. I have left my post. I am behind you.'),
  l10_sato_hold: line('DR SATO', "Press it and keep it pressed. Let go before they're through, and it closes.", RADIO.urgent),
  l10_sato_slip: line('DR SATO', "It's closing! Press it again! Now!", RADIO.call, { expires: 1.2, repeat: true, cuts: true }),
  l10_sato_half: line('DR SATO', 'Half of them are on the grass. I can see the trees, Vaughn.'),
  l10_garrick_door: line('COL GARRICK', "That's not a door, son, it's a hole in the world! You don't get to choose who goes through it!", RADIO.urgent),
  l10_holt_neither: line('SGT HOLT', 'Neither do you.', RADIO.urgent),
  l10_garrick_both: line('COL GARRICK', "Then I'll stand in both of them. Same as you.", RADIO.urgent),
  l10_garrick_down: line('COL GARRICK', 'Leave me. Watch the path.', RADIO.urgent),
  l10_nell_last: line('NELL PRYCE', "That's the last of mine. Go on, my loves, go on!", RADIO.urgent),
  l10_marsh_quick: line('ASF PVT MARSH', 'Go on. Quick. Before anyone looks.', RADIO.urgent),
  l10_okafor_rifles: line('CPL OKAFOR', "Sarge! There's rifles on the path behind us!", RADIO.urgent),
  l10_wren_doors: line('CONTROL', "That's everyone. Somebody has to stay and mind the doors. Go on, Holt."),
  l10_sato_spent: line('DR SATO', "It's done, Vaughn. It's spent."),
  l10_sato_spent_alt: line('DR SATO', "It let go for you. It's done, Vaughn."),
});
export const OPENDOOR_VOICE_IDS = Object.freeze(Object.keys(OPENDOOR_LINES));

/** Text only, never recorded. */
export const OPENDOOR_BARKS = Object.freeze({
  company: Object.freeze(['Hold fire, families!', 'Other side, other side!', "He's in both, watch your line!", 'Keep off the path!', 'Left of the crowd, move!', 'That is the Sergeant!']), // ASF
  rear: Object.freeze(['Keep it moving, mind the edge!', 'Still with you, Sarge!', 'Two abreast, nobody runs!', 'I have the little one, go!']), // CPL OKAFOR
  families: Object.freeze(['Is that grass?', 'It smells of rain.', "There's no lid on it.", 'Keep hold of my sleeve.', 'I can feel the air move.', 'Mum, look how far up it goes.']), // BLOCK 17
  crossing: Object.freeze(['Behind you, son.', 'Other side, Holt.', 'I trained you better than that.', 'Look where I am, not where I was.']), // COL GARRICK
  ines: Object.freeze(['There. That should let the water out.', 'And the next one.']), // INES MOREAU
});
const SPEAKERS = Object.freeze({ company: 'ASF', rear: 'CPL OKAFOR', families: 'BLOCK 17', crossing: 'COL GARRICK', ines: 'INES MOREAU' });
export const barkSpeaker = (kind) => SPEAKERS[kind] ?? 'ASF';
/** The n-th bark of a kind, round and round, or ''. */
export const pickOpendoorBark = (kind, n = 0) => {
  const list = OPENDOOR_BARKS[kind];
  return list ? list[Math.abs(Math.trunc(n)) % list.length] : '';
};
