/**
 * Computer difficulty levels. Each level changes how Stockfish actually plays: "Skill Level" makes the engine
 * deliberately choose weaker moves at low settings, and the depth and time limits cap how far it calculates.
 */
export interface EngineLevel {
  level: number;
  label: string;
  description: string;
  skill: number;
  depth: number;
  moveTimeMs: number;
}

export const ENGINE_LEVELS: EngineLevel[] = [
  { level: 1, label: 'Beginner', description: 'Learning the moves', skill: 0, depth: 1, moveTimeMs: 50 },
  { level: 2, label: 'Novice', description: 'Casual first games', skill: 3, depth: 2, moveTimeMs: 100 },
  { level: 3, label: 'Casual', description: 'Knows the basics', skill: 6, depth: 4, moveTimeMs: 150 },
  { level: 4, label: 'Club', description: 'A solid club player', skill: 9, depth: 6, moveTimeMs: 250 },
  { level: 5, label: 'Advanced', description: 'Punishes mistakes', skill: 12, depth: 8, moveTimeMs: 400 },
  { level: 6, label: 'Expert', description: 'Strong tournament play', skill: 15, depth: 10, moveTimeMs: 600 },
  { level: 7, label: 'Master', description: 'Very hard to beat', skill: 18, depth: 13, moveTimeMs: 900 },
  { level: 8, label: 'Maximum', description: 'Full engine strength', skill: 20, depth: 18, moveTimeMs: 1500 },
];

export function engineLevel(level: number): EngineLevel {
  return ENGINE_LEVELS[Math.min(Math.max(level, 1), ENGINE_LEVELS.length) - 1];
}
