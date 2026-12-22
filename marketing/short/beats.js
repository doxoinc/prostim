// When things happen, scene by scene, all counted from the narrator's words. The scenes move on these beats and the
// sound (sfx.mjs) hits on them.
export function beats({ w, p, scenes: S, DURATION }) {
  const one = { impact: w('this', 0) + 0.02, letter: w('this', 1) - 0.12, flip: S.play[0] - 0.1, swipes: [w('feed', 1) - 0.1, w('feed', 3) - 0.05, w('swipe', 1) - 0.12], lie: w('swipe', 1) + 0.36, rise: w('swipe', 5) - 0.2, broke: w('broke', 1) + 0.3, press: w('press', 1) + 0.12 };
  one.rewind = [one.press + 0.12, one.press + 0.68]; one.stand = one.rewind[1] + 0.06; one.spin = one.stand + 0.3; one.give = S.bug[1] - 0.52;
  // The ball over the islands: when it leaves and when it lands.
  one.hops = [[one.rise + 0.18, one.rise + 0.62], [w('nodown', 1) - 0.12, w('nodown', 1) + 0.3], [w('nostore', 1) - 0.12, w('nostore', 1) + 0.3], [p('nostore').end - 0.05, p('nostore').end + 0.42], [one.broke - 0.46, one.broke]];
  const two = { in: S.ai[0], scan: [w('finds', 0) - 0.15, w('finds', 1) + 0.2], found: w('finds', 1) + 0.2, fix: w('fixes', 0) + 0.02, pack: w('builds', 0) - 0.05, cube: w('builds', 1) + 0.22, phone: w('phone', 0) - 0.2, inside: w('phone', 2) - 0.1, laptop: p('phone').end - 0.1, shut: w('nopc', 1) - 0.05 };
  const three = { in: S.ship[0], leap: w('out', 0) + 0.08, burst: w('out', 1) + 0.1, wave: w('all', 1) - 0.05, down: w('helper', 0) - 0.3, spark: w('reward', 0) - 0.02 };
  const four = { in: S.climb[0], stops: [w('play', 0), w('hint', 0), w('back', 0)], higher: w('higher', 0), out: S.climb[1] };
  const five = { in: S.end[0], land: w('dot', 0) + 0.02, letter: w('dot', 2) + 0.24, jump: w('top', 0) + 0.12, land2: w('top', 2) + 0.12, name: w('name', 0) - 0.04, home: DURATION - 0.95 };
  return { one, two, three, four, five };
}
