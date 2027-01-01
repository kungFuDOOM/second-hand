/**
 * Script of level 11, THREE DAYS: id -> { speaker, text, priority, expires?, repeat?, cuts? }. The id is also the
 * recording's file name (public/assets/audio/voice/<id>.mp3). A line with no recording yet shows as text only
 * (fx/music.js). Said through radioQueue.js. The quarrel by the bandstand and the bridge are in cinematics/threedaysScenes.js.
 * Plain commas and periods, no dashes. Holt says nothing in this level.
 */
import { RADIO } from './transitLines.js';

const line = (speaker, text, priority = RADIO.story, more = {}) => Object.freeze({ speaker, text, priority, ...more });
const nell = (text, priority, more) => line('NELL PRYCE', text, priority, more);
const ines = (text, priority, more) => line('INES MOREAU', text, priority, more);
const sato = (text, priority, more) => line('DR SATO', text, priority, more);

export const THREEDAYS_LINES = Object.freeze({
  l11_nell_tea: nell('Tea is river water and good intentions. Drink it.'),
  l11_nell_bucket: nell('Full name, block number, and can you carry a bucket?', RADIO.traffic, { expires: 8 }),
  l11_sato_click: sato("You don't have to keep checking."),
  l11_nell_send: nell("Go with her. We'll be here. Where would we go?"),
  l11_ines_meet: ines("You. You're always where I'm about to look."),
  l11_ines_readings: ines('My office is on the barrier. You should see the readings. Somebody should.'),
  l11_ines_eleven: ines('The eleven is late. The eleven is always late.', RADIO.traffic, { expires: 10 }),
  l11_ines_gate4: ines("Gate 4 again. I've written to them six times. They postponed the refit."),
  l11_ines_monday: ines("And that's Alder. On Monday it was nothing."),
  l11_sato_fifteenth: sato('Fifteenth of October. The plaque.', RADIO.urgent),
  l11_sato_week: sato("Vaughn. We didn't come home. We came to the week it ended.", RADIO.urgent),
  l11_ines_beacon: ines('Signal pistol. One when the wind backs, so the town knows somebody is watching.'),
  l11_ines_days: ines('Three days.', RADIO.urgent),
  l11_okafor_stop: line('CPL OKAFOR', 'So we stop it.', RADIO.urgent),
  l11_brandt_build: line('SPC BRANDT', 'Or we build the arc ourselves. Properly, this time.', RADIO.urgent),
});
export const THREEDAYS_VOICE_IDS = Object.freeze(Object.keys(THREEDAYS_LINES));

/** What brings him back when he has wandered off. Text only. */
export const WAIT_LINES = Object.freeze(['This way. It is not far.', 'I can wait. I am used to waiting.', 'Take your time. I will be over here.']);

const talk = (x, z, a, one, b, two) => Object.freeze({ x, z, lines: Object.freeze([Object.freeze([a, one]), Object.freeze([b, two])]) });
/** Talk he walks past, text only: [metres into the level, z], two people, one line each. */
export const THREEDAYS_BARKS = Object.freeze([
  talk(16, -5, 'WOMAN FROM 17', 'Your shoes are wet.', 'OLD MAN', 'The ground is wet. It is allowed to be.'),
  talk(21, 7, 'BOY', 'Who waters all this?', 'HIS MOTHER', 'Nobody. It just comes down.'),
  talk(26, -8, 'MAN WITH A LIST', 'Marsh, Block 17, two children.', 'YOUNG WOMAN', 'Three. One is up the tree.'),
  talk(31, 9, 'MAN IN A QUEUE', 'What is this queue for?', 'WOMAN IN FRONT', 'I do not know. I saw a queue.'),
  talk(36, -6, 'OLD WOMAN', 'I am not taking my shoes off it.', 'HER SISTER', 'You have stood there since dawn, Ada.'),
  talk(41, 8, 'GIRL', 'It licked me.', 'HER FATHER', 'Did you ask whose it was?'),
  talk(46, 5, 'MAN WITH A BUCKET', 'Hale, Block 17, and yes.', 'WARDEN', 'Then follow the other buckets.'),
  talk(61, -6, 'YOUNG MAN', 'I keep looking for the ceiling.', 'WOMAN FROM 17', 'Look at your feet. It passes.'),
  talk(66, 6, 'PARK KEEPER', 'Are you all with the choir?', 'NIGHT SHIFT MAN', 'Yes. We are all with the choir.'),
  talk(74, -5, 'WOMAN WITH A COAT', 'Somebody gave me this. For nothing.', 'HER NEIGHBOUR', 'Nobody asked for a card?'),
  talk(79, 7, 'OLD MAN', 'Smell that. Bread.', 'BOY', 'Is it somebody else\'s?'),
  talk(104, -9, 'SHOPKEEPER', 'Lovely morning for it.', 'CUSTOMER', 'They say it will turn by the weekend.'),
  talk(120, -8.6, 'NEWS SELLER', 'Courier! Gate refit put off again!', 'MAN IN A HAT', 'Again? Give me the one with the crossword.'),
  talk(132, 13, 'GIRL', 'Play the other one.', 'BUSKER', 'This is the other one.'),
  talk(150, 14, 'WOMAN AT THE STOP', 'Is that the eleven?', 'TRAM INSPECTOR', 'That was the last eleven. This is the next one, late.'),
  talk(164, -9, 'FISH SELLER', 'Herring, four. Three if you smile.', 'CUSTOMER', 'It was three on Monday.'),
  talk(177, 18, 'FISHERMAN', 'Glass is dropping.', 'HIS FRIEND', 'Your glass is always dropping.'),
  talk(200, -10, 'WOMAN WITH KEYS', 'I shut up early on Saturday. My sister is coming.', 'NEIGHBOUR', 'Bring her to ours. Bring the good chairs.'),
  talk(214, 18, 'BOY', 'Can we see it close? The barrier?', 'HIS AUNT', 'It is not going anywhere.'),
  talk(354, 11, 'TRAM DRIVER', 'End of the line. Mind the step.', 'PASSENGER', 'Windy up here.'),
]);
