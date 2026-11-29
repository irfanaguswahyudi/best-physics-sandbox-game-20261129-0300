// Mission catalogue for the title screen and HUD. The numbers live in
// config.js (MISSIONS); this file is the presentation layer: order,
// star math and the blurbs the player reads.
import { MISSIONS } from './config.js';

export const MISSION_ORDER = ['free', 'tower', 'bridge', 'launch', 'wreck'];

export function starsFor(missionId, score) {
  const mission = MISSIONS[missionId] ?? MISSIONS.free;
  let stars = 0;
  for (const threshold of mission.starThresholds) {
    if (score >= threshold) stars++;
  }
  return stars;
}

export function missionBlurb(missionId) {
  switch (missionId) {
    case 'tower':
      return 'Stack timber and steel past the red line, then hold it together while the ground shakes. Triangles are your friends; a wide base is your best friend.';
    case 'bridge':
      return 'A chasm splits the yard. Span it with beams, ropes and nerve, then roll the cart across to the flag on the far bank. What falls in the gap stays in the gap.';
    case 'launch':
      return 'Build a ramp, add a spring kicker if you dare, and send the cart flying into the mint target zone. Speed is nothing without aim.';
    case 'wreck':
      return 'Six crates sit pretty on a platform. You have a wrecking ball, bombs and a scrap budget. Every crate off the slab wins — style is up to you.';
    default:
      return 'An open yard, a full toolbox and gravity. Build a tower, a bridge, a catapult — then find out exactly where it breaks.';
  }
}

export { MISSIONS };
