// Scene start times in seconds, aligned to the voice-over.
// assets/voiceover.mp3 is played at 1.1× (voTempo); times below are after that speed-up.
// Each scene starts ~0.2 s before its sentence, found with:
//   ffmpeg -i assets/voiceover.mp3 -af silencedetect=noise=-38dB:d=0.18 -f null -
//
//   hook      "Your phone screen just cracked."                       0.00
//   question  "Repair it... or replace it?"                           1.77
//   brand     "RepairWise tests one idea: ... more of them repair."   4.09
//   reveal    "It's a role-play, and it says so up front."            9.27
//   flag      "A Flagsmith flag splits everyone fifty-fifty."        12.23
//   versions  "Half see only the repair price. The other half ..."   15.45
//   events    "Every choice flows back to Flagsmith as an event."    22.68
//   results   "In our simulated run, repairs rose eighteen ..."      25.73
//   end       "RepairWise. Repair more. Waste less."                 32.91
window.TIMING = {
  voTempo: 1.1,
  scenes: { hook: 0, question: 1.77, brand: 4.09, reveal: 9.27, flag: 12.23, versions: 15.45, events: 22.68, results: 25.73, end: 32.91 },
  end: 37.6,
};
