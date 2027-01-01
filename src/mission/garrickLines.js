/**
 * Radio script of level 8, GARRICK: id -> { speaker, text, priority, expires?, repeat?, cuts? }, said through radioQueue.js.
 * The id is also the recording's file name (public/assets/audio/voice/<id>.mp3). A line with no recording yet shows as
 * text only (fx/music.js). The lines of `l8_order` are here as well, because that scene is played in the room while the
 * player walks; those of the intro and the ending are in cinematics/garrickScenes.js. Plain commas and periods, no dashes.
 */
import { RADIO } from './transitLines.js';

const line = (speaker, text, priority = RADIO.story, more = {}) => Object.freeze({ speaker, text, priority, ...more });
const GARRICK = 'COL GARRICK';
const HART = 'ADMINISTRATOR HART';
const ROWAN = 'KIT ROWAN';

export const GARRICK_LINES = Object.freeze({
  l8_order_hart_01: line(HART, "Every arc has a door it doesn't talk about, Ross. Ours just turned up on a sergeant's wrist.", RADIO.urgent),
  l8_order_hart_02: line(HART, 'Whoever controls it controls who gets to leave.', RADIO.urgent),
  l8_order_garrick_01: line(GARRICK, "And the list, Administrator? Block 17 isn't on it.", RADIO.urgent),
  l8_order_hart_03: line(HART, "Four thousand people who can start again. I didn't write it to be liked.", RADIO.urgent),
  l8_order_hart_04: line(HART, 'Bring it to me.', RADIO.urgent),
  l8_garrick_tether: line(GARRICK, 'Four seconds over there, and it drags me home. Plan the landing, old man.'),
  l8_brandt_crew: line('SPC BRANDT', 'Nine or ten of them, Colonel. The one giving orders is Kit Rowan. Her father dug this site.'),
  l8_notice_tiers: line('CIVIL NOTICE', 'All tiers are closed. Your patience keeps the arc standing.', RADIO.traffic, { expires: 20 }),
  l8_rowan_flattered: line(ROWAN, "That's the Colonel. In person! Well, now I'm flattered.", RADIO.urgent),
  l8_garrick_yield: line(GARRICK, "Put the rigs down and walk out. The company won't ask as nicely."),
  l8_rowan_glitch: line(ROWAN, 'You lot told my dad it was a glitch. He died thinking he was mad.'),
  l8_garrick_mine: line(GARRICK, 'They told me the same about mine.'),
  l8_rowan_coat: line(ROWAN, 'Then why are you still wearing their coat?', RADIO.urgent),
  l8_garrick_go: line(GARRICK, 'Leave the rigs. Take your people and go. I was never here.', RADIO.urgent),
  l8_marsh_lift: line('ASF PVT MARSH', "Colonel? It's Marsh, sir. Do you want us down there?"),
  l8_garrick_marsh: line(GARRICK, "No, son. Stay by the lift. That's an order, and a kind one."),
});
export const GARRICK_VOICE_IDS = Object.freeze(Object.keys(GARRICK_LINES));

/** Rowan's crew, text only, never recorded. */
export const GARRICK_BARKS = Object.freeze({
  contact: Object.freeze(['Company man! By the door!', "It's him! It's the old man himself!", 'Get behind something!']),
  flank: Object.freeze(['Go round, go round!', 'Get on his left!']),
  reload: Object.freeze(['Changing mags!', 'Cover me, I am out!']),
  gone: Object.freeze(["He's gone! He's behind us!", 'Where did he go? He was right there!']),
  back: Object.freeze(["He's back!", 'Behind you! Behind you!']),
  down: Object.freeze(['Man down!', 'They got Tam!']),
  fallback: Object.freeze(['Fall back! Two at a time!', 'Out! Everybody out!']),
});
/** The n-th shout of a kind, round and round, or ''. */
export const pickGarrickBark = (kind, n = 0) => {
  const list = GARRICK_BARKS[kind];
  return list ? list[Math.abs(Math.trunc(n)) % list.length] : '';
};
