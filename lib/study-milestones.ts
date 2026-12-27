export const levels = [
  { xp: 0, name: "Starting out" },
  { xp: 1, name: "First points" },
  { xp: 50, name: "Getting into a routine" },
  { xp: 150, name: "Regular learner" },
  { xp: 300, name: "Dedicated learner" },
  { xp: 600, name: "Rising star" },
  { xp: 1000, name: "Study star" },
  { xp: 2500, name: "All-star" },
  { xp: 5000, name: "Study champion" },
  { xp: 10000, name: "Hall of fame" },
];
export const streaks = [1, 3, 7, 14, 21, 30, 60, 90, 180, 365];
export function levelFor(xp: number) {
  return levels.reduce(
    (best, level) => (xp >= level.xp ? level : best),
    levels[0],
  );
}
export function streakFor(days: number) {
  return streaks.filter((d) => days >= d).pop() ?? 0;
}
