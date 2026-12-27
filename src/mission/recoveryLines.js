/**
 * Radio script of level 5, RECOVERY: id -> { speaker, text }. The id is also the recording's file name
 * (public/assets/audio/voice/<id>.mp3). A line with no recording yet shows as text only (fx/music.js).
 * Lines of the ending are in cinematics/scenes.js. Plain commas and periods, no dashes.
 */
const line = (speaker, text) => Object.freeze({ speaker, text });

export const RECOVERY_LINES = Object.freeze({
  l5_wren_intro: line('CONTROL', "You're under Dig Nine, Holt. Tier Minus Six. The drawings say there is nothing down there. That's why I kept the old drawings."),
  l5_sato_lab: line('DR SATO', "They didn't close this. They just left. Sixty years, and the chairs are still pushed back."),
  l5_wren_kestrel: line('CONTROL', "That's a Kestrel. Arc carbine. It jumps from one man to the next, so let them bunch up."),
  l5_garrick_tethers: line('COL GARRICK', 'Fourth Company, he is in the intake. Tethers on. If he goes back, you go back after him.'),
  l5_okafor_followed: line('CPL OKAFOR', 'Sarge, one of them just went. He went after you. They can follow you now.'),
  l5_okafor_snap: line('CPL OKAFOR', 'Shift while one is still coming through and you snap his line. Ha! Did you see his face?'),
  l5_brandt_steam: line('SPC BRANDT', 'Steam main across the south lane. The valve is rusted open in 2650. In 2411 somebody still oiled it.'),
  l5_brandt_lock: line('SPC BRANDT', 'Lock released. I count armor on the other side. You did not hear that from me.'),
  l5_sato_core: line('DR SATO', "That's the LONGCASE archive. Start the copy at the console, then keep them off it. I'll do the rest."),
  l5_log_transit: line('LONGCASE LOG', 'Pilot Garrick reports full transit. Anchor holds. The window is real. Recommendation. Close the program, seal the device, classify all reports as equipment fault.'),
  l5_sato_redacted: line('DR SATO', 'They knew. Sixty years ago, they knew. And the anchor date is blacked out on every page.'),
  l5_garrick_hold: line('COL GARRICK', 'Step away from the console, Sergeant. What is in there has only ever cost people.'),
  l5_wren_blackout: line('CONTROL', "That's the grid. Every tier from here down. That isn't them, Holt. They're in the dark too."),
  l5_sato_copied: line('DR SATO', "I have it. All of it. Now get out of there, please."),
  l5_okafor_lift: line('CPL OKAFOR', "Lift's at the east end, Sarge. I've got the door."),
});
export const RECOVERY_VOICE_IDS = Object.freeze(Object.keys(RECOVERY_LINES));
