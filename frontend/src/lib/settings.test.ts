import { describe, expect, it } from 'vitest';
import { loadSettings } from './settings';

describe('settings persistence', () => {
  it('keeps valid saved values and replaces unknown ones with defaults', () => {
    const s = loadSettings(JSON.stringify({ boardTheme: 'wood', pieceStyle: 'neon', engineLines: 4, analysisSpeed: 'deep', sound: false }));
    expect(s.boardTheme).toBe('wood');
    expect(s.pieceStyle).toBe('classic');
    expect(s.engineLines).toBe(3);
    expect(s.analysisSpeed).toBe('deep');
    expect(s.sound).toBe(false);
  });

  it('migrates board themes from older versions and survives corrupt JSON', () => {
    expect(loadSettings(JSON.stringify({ boardTheme: 'forest' })).boardTheme).toBe('emerald');
    expect(loadSettings('{oops').theme).toBe('dark');
  });
});
