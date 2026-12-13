import type { GameMode } from '../api/types';

/**
 * Original line illustrations for the four ways to play. They inherit `currentColor` (the mode's tint), so each
 * mode keeps its own identity in both themes.
 */
export function ModeArt({ mode }: { mode: GameMode | 'ANALYSIS' }) {
  switch (mode) {
    case 'LOCAL':
      // Two players facing each other across one shared board.
      return (
        <svg viewBox="0 0 240 112" aria-hidden="true">
          <g opacity="0.18" fill="currentColor">
            {Array.from({ length: 16 }, (_, i) => (
              <rect key={i} x={88 + (i % 4) * 16} y={24 + Math.floor(i / 4) * 16} width="16" height="16" opacity={(i + Math.floor(i / 4)) % 2 ? 1 : 0.35} />
            ))}
          </g>
          <rect x="88" y="24" width="64" height="64" rx="3" fill="none" stroke="currentColor" strokeOpacity="0.6" />
          <g fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <circle cx="44" cy="44" r="12" />
            <path d="M22 94c2-18 12-28 22-28s20 10 22 28" />
            <circle cx="196" cy="44" r="12" />
            <path d="M174 94c2-18 12-28 22-28s20 10 22 28" />
            <path d="M66 72l18-6M174 72l-18-6" strokeOpacity="0.6" strokeDasharray="2 5" />
          </g>
          <text x="120" y="61" textAnchor="middle" fontSize="22" fill="currentColor">♞</text>
        </svg>
      );
    case 'COMPUTER':
      // A circuit board with an engine core.
      return (
        <svg viewBox="0 0 240 112" aria-hidden="true">
          <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeOpacity="0.45" strokeLinecap="round">
            <path d="M0 30h60l14 14h20M0 82h52l16-16h26M240 30h-60l-14 14h-20M240 82h-52l-16-16h-26M120 0v26M120 112V86" />
            <circle cx="60" cy="30" r="3" fill="currentColor" />
            <circle cx="52" cy="82" r="3" fill="currentColor" />
            <circle cx="180" cy="30" r="3" fill="currentColor" />
            <circle cx="188" cy="82" r="3" fill="currentColor" />
          </g>
          <rect x="94" y="26" width="52" height="60" rx="10" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="2" />
          <g stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M102 26v-6M112 26v-6M128 26v-6M138 26v-6M102 86v6M112 86v6M128 86v6M138 86v6" />
          </g>
          <text x="120" y="67" textAnchor="middle" fontSize="28" fill="currentColor">♜</text>
        </svg>
      );
    case 'ONLINE':
      // Two boards linked over the network.
      return (
        <svg viewBox="0 0 240 112" aria-hidden="true">
          <g fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="22" y="30" width="62" height="44" rx="6" />
            <path d="M40 84h26M53 74v10" />
            <rect x="156" y="30" width="62" height="44" rx="6" />
            <path d="M174 84h26M187 74v10" />
          </g>
          <path d="M92 52c18-26 38-26 56 0" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="3 6" strokeLinecap="round" />
          <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeOpacity="0.7">
            <path d="M108 26a18 18 0 0 1 24 0M113 33a10 10 0 0 1 14 0" />
          </g>
          <circle cx="120" cy="40" r="2.5" fill="currentColor" />
          <text x="53" y="61" textAnchor="middle" fontSize="20" fill="currentColor">♛</text>
          <text x="187" y="61" textAnchor="middle" fontSize="20" fill="currentColor">♚</text>
        </svg>
      );
    case 'ANALYSIS':
      // An evaluation curve with a branching variation.
      return (
        <svg viewBox="0 0 240 112" aria-hidden="true">
          <path d="M0 56h240" stroke="currentColor" strokeOpacity="0.25" strokeDasharray="3 4" />
          <path
            d="M0 58 C20 54 30 50 46 52 S76 66 92 60 S120 36 140 40 S170 70 190 64 S224 40 240 44"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
          />
          <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeOpacity="0.75">
            <path d="M140 40v-16h40M140 40v-16" />
            <path d="M160 24v-10h28" strokeOpacity="0.5" />
          </g>
          <circle cx="140" cy="40" r="5" fill="currentColor" />
          <circle cx="180" cy="24" r="3.5" fill="currentColor" />
          <circle cx="188" cy="14" r="3" fill="currentColor" fillOpacity="0.6" />
          <rect x="22" y="76" width="70" height="8" rx="4" fill="currentColor" fillOpacity="0.25" />
          <rect x="22" y="90" width="44" height="8" rx="4" fill="currentColor" fillOpacity="0.15" />
        </svg>
      );
  }
}
