/**
 * Radio script of level 6, TRANSIT SPINE: id -> { speaker, text, priority, expires?, repeat?, cuts? }. The id is also the
 * recording's file name (public/assets/audio/voice/<id>.mp3). A line with no recording yet shows as text only
 * (fx/music.js). Said through radioQueue.js. Lines of the ending are in cinematics/transitOutro.js.
 * Plain commas and periods, no dashes.
 */

/** Who goes first when two lines wait. A call that is about the next three seconds beats any story. */
export const RADIO = Object.freeze({ traffic: 1, story: 2, urgent: 3, call: 4 });

const line = (speaker, text, priority = RADIO.story, more = {}) => Object.freeze({ speaker, text, priority, ...more });
/** Only good while the thing it is about is still ahead. */
const call = (text) => line('CPL OKAFOR', text, RADIO.call, { expires: 1.6, repeat: true, cuts: true });
const traffic = (text) => line('INES MOREAU', text, RADIO.traffic, { expires: 3 });

export const TRANSIT_LINES = Object.freeze({
  l6_wren_intro: line('CONTROL', "They're shutting the whole arc, Holt. The spine still runs to Block 17. Nobody is meant to drive on it. There's a Jackal in that bay."),
  l6_notice_deserter: line('CIVIL NOTICE', 'Sergeant Vaughn Holt is a danger to the arc. Report his location.'),
  l6_okafor_drive: line('CPL OKAFOR', 'You drive. I shoot. You do the... thing.'),
  l6_okafor_gate_01: call("Gate's down, down, down!"),
  l6_okafor_gate_02: call('Another gate, Sarge! Do the thing!'),
  l6_okafor_gap_01: call("No road! Sarge, there's no road!"),
  l6_okafor_crossed: line('CPL OKAFOR', "Sarge? Where's the roof? Why is there so much up?", RADIO.urgent),
  l6_ines_tram_01: traffic('One coming in, one going out. The middle line is clear. Why am I saying this out loud?'),
  l6_ines_tram_02: traffic("That makes eleven trams. Stay on the middle line. Stay... who am I talking to?"),
  l6_okafor_pursuit: line('CPL OKAFOR', "Interceptors, right behind us! Keep it straight, I've got them.", RADIO.urgent, { expires: 9 }), // long enough to follow a tram call
  l6_garrick_order: line('COL GARRICK', 'All units, that is my sergeant in that Jackal. Stop the vehicle. Bring him back breathing.'),
  l6_okafor_gate_stop: line('CPL OKAFOR', "Main gate, and it won't open for us. The override's in the control room. Go, I'll watch the road."),
  l6_okafor_breach: line('CPL OKAFOR', "That's a Breach-40 on the rack. Take it, Sarge. It doesn't care about armor."),
  l6_okafor_go: line('CPL OKAFOR', "Gate's moving! Back in the Jackal, Sarge. Block 17's at the far end of this.", RADIO.urgent),
  l6_okafor_jump: line('CPL OKAFOR', "The span's gone! The ramp isn't. Don't you dare brake!", RADIO.call, { expires: 3, cuts: true }),
});
export const TRANSIT_VOICE_IDS = Object.freeze(Object.keys(TRANSIT_LINES));

/** Text only, never recorded: `radio.bark(text, { speaker })`, Okafor unless said otherwise. Pick with pickBark. */
export const TRANSIT_BARKS = Object.freeze({
  gate: Object.freeze(['Gate! Gate!', 'Red lights, Sarge!', "It's shut! Go, go!", 'Down again! Shift!']),
  gap: Object.freeze(['Hole! Big hole!', 'The deck stops! Shift!', 'Missing span, dead ahead!']),
  tram: Object.freeze(['Tram! That is a whole tram!', 'Blocked! Other side!', 'People on the track! Shift!']),
  clear: Object.freeze(['Clear!', "We're through!", 'Ha! Again!', 'Clear, clear. Keep going.']),
  hit: Object.freeze(['That was a wall, Sarge.', 'Paint. Only paint.', "She won't take many of those."]),
  kill: Object.freeze(["That's one off us!", 'Scratch that one!', "He's rolling! He's done!"]),
  ram: Object.freeze(["He's coming in! Hold on!", 'Ram! Left or right, pick one!']),
  boost: Object.freeze(['Oh, it does that?', "Don't tell motor pool!"]),
  lost: Object.freeze(["They can't follow us here. Can they?", 'Where did they go? Where did we go?']),
  run: Object.freeze(['One more stretch, Sarge.', 'Foot down. All the way down.']),
  landed: Object.freeze(["We're down. We're down! Are we down?"]),
  traffic: Object.freeze(['Clear on the middle line.', 'There goes the twelve.', 'Mind the gap in the timetable.']), // INES MOREAU
  asf: Object.freeze(['Contact, eastbound!', "He's gone. He was right there.", 'Stay on the spine, he comes back.', "That's Holt!"]), // ASF
});
/** The n-th bark of a kind, round and round, or ''. */
export const pickBark = (kind, n = 0) => {
  const list = TRANSIT_BARKS[kind];
  return list ? list[Math.abs(Math.trunc(n)) % list.length] : '';
};
