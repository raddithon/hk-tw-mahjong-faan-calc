'use client';

type ParsedTile =
  | { kind: 'wan'; rank: number }
  | { kind: 'dot'; rank: number }
  | { kind: 'bam'; rank: number }
  | { kind: 'wind'; dir: 'E' | 'S' | 'W' | 'N' }
  | { kind: 'dragon'; which: 'C' | 'F' | 'B' }
  | { kind: 'season'; rank: number }
  | { kind: 'flower'; rank: number }
  | { kind: 'unknown'; text: string };

export interface MahjongTileProps {
  /** Tile code / id (auto-matches m1/1m/wan1/p1/s1/E/C/F/B/f1/春 etc.) */
  tile: string;
  /** Optional display text fallback (e.g. tile.label or tile.nameZh) */
  label?: string;
  /** Show classic emerald jade back (great for 暗槓 concealed tiles) */
  faceDown?: boolean;
  /** Sizing tuned so 9 tiles fit cleanly across mobile & desktop rows */
  size?: 'xs' | 'sm' | 'md' | 'lg';
  /** Highlight border (e.g. winning tile 糊牌) */
  highlight?: boolean;
  /** Dim when all 4 copies are already used */
  dimmed?: boolean;
  className?: string;
}

const BLUE = '#163f7a';
const GREEN = '#187544';
const RED = '#b82520';
const INK = '#162032';
const IVORY_INNER = '#fbf6ea';
const CALLIGRAPHY_FONT =
  "'BiauKai', 'Kaiti TC', 'STKaiti', 'DFKai-SB', 'Songti TC', 'Noto Serif TC', 'PMingLiU', serif";

const WAN_CHARS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const WIND_CHARS: Record<'E' | 'S' | 'W' | 'N', string> = {
  E: '東',
  S: '南',
  W: '西',
  N: '北',
};
const SEASON_CHARS = ['', '春', '夏', '秋', '冬'];
const FLOWER_CHARS = ['', '梅', '蘭', '竹', '菊'];

function parseSingleToken(raw: string): ParsedTile | null {
  const s = raw.trim();
  if (!s) return null;
  const low = s.toLowerCase();

  // Chinese direct matches
  if (s === '東') return { kind: 'wind', dir: 'E' };
  if (s === '南') return { kind: 'wind', dir: 'S' };
  if (s === '西') return { kind: 'wind', dir: 'W' };
  if (s === '北') return { kind: 'wind', dir: 'N' };
  if (s === '中') return { kind: 'dragon', which: 'C' };
  if (s === '發' || s === '发') return { kind: 'dragon', which: 'F' };
  if (s === '白' || s === '白板') return { kind: 'dragon', which: 'B' };

  const sIdx = SEASON_CHARS.indexOf(s[0]);
  if (sIdx >= 1 && s.length <= 2) return { kind: 'season', rank: sIdx };
  const fIdx = FLOWER_CHARS.indexOf(s[0]);
  if (fIdx >= 1 && s.length <= 2) return { kind: 'flower', rank: fIdx };

  const zhWan = s.match(/^([一二三四五六七八九])萬$/);
  if (zhWan) {
    return { kind: 'wan', rank: WAN_CHARS.indexOf(zhWan[1]) };
  }
  const numWan = s.match(/^([1-9])萬$/);
  if (numWan) return { kind: 'wan', rank: Number(numWan[1]) };
  const numDot = s.match(/^([1-9])筒$/);
  if (numDot) return { kind: 'dot', rank: Number(numDot[1]) };
  const numBam = s.match(/^([1-9])(索|條)$/);
  if (numBam) return { kind: 'bam', rank: Number(numBam[1]) };

  // Single-letter honors (case-sensitive before lowercase word matches)
  if (s === 'E') return { kind: 'wind', dir: 'E' };
  if (s === 'S') return { kind: 'wind', dir: 'S' };
  if (s === 'W') return { kind: 'wind', dir: 'W' };
  if (s === 'N') return { kind: 'wind', dir: 'N' };
  if (s === 'C' || s === 'R' || s === 'Z') return { kind: 'dragon', which: 'C' };
  if (s === 'F' || s === 'G') return { kind: 'dragon', which: 'F' };
  if (s === 'B' || s === 'P') return { kind: 'dragon', which: 'B' };

  // Word honors
  if (low === 'east' || low === 'wind_e' || low === 'we')
    return { kind: 'wind', dir: 'E' };
  if (low === 'south' || low === 'wind_s' || low === 'ws')
    return { kind: 'wind', dir: 'S' };
  if (low === 'west' || low === 'wind_w' || low === 'ww')
    return { kind: 'wind', dir: 'W' };
  if (low === 'north' || low === 'wind_n' || low === 'wn')
    return { kind: 'wind', dir: 'N' };

  if (
    ['red', 'zhong', 'chun', 'dragon_r', 'dragon_c', 'dragon_red', 'rd'].includes(
      low
    )
  ) {
    return { kind: 'dragon', which: 'C' };
  }
  if (
    ['green', 'fa', 'hatsu', 'dragon_g', 'dragon_f', 'dragon_green', 'gd'].includes(
      low
    )
  ) {
    return { kind: 'dragon', which: 'F' };
  }
  if (
    [
      'white',
      'bai',
      'haku',
      'blank',
      'dragon_w',
      'dragon_p',
      'dragon_b',
      'dragon_white',
      'wd',
      'wh',
    ].includes(low)
  ) {
    return { kind: 'dragon', which: 'B' };
  }

  // Seasons / Flowers
  if (['spring', 'season1', 'season_1', 'f1', 'flower1', 'flower_1'].includes(low))
    return { kind: 'season', rank: 1 };
  if (['summer', 'season2', 'season_2', 'f2', 'flower2', 'flower_2'].includes(low))
    return { kind: 'season', rank: 2 };
  if (['autumn', 'fall', 'season3', 'season_3', 'f3', 'flower3', 'flower_3'].includes(low))
    return { kind: 'season', rank: 3 };
  if (['winter', 'season4', 'season_4', 'f4', 'flower4', 'flower_4'].includes(low))
    return { kind: 'season', rank: 4 };

  if (['plum', 'mei', 'g1', 'flower5', 'flower_5', 'f5'].includes(low))
    return { kind: 'flower', rank: 1 };
  if (['orchid', 'lan', 'g2', 'flower6', 'flower_6', 'f6'].includes(low))
    return { kind: 'flower', rank: 2 };
  if (['bamboo', 'zhu', 'bamboo_f', 'g3', 'flower7', 'flower_7', 'f7'].includes(low))
    return { kind: 'flower', rank: 3 };
  if (
    ['chrysanthemum', 'mum', 'ju', 'chrys', 'g4', 'flower8', 'flower_8', 'f8'].includes(
      low
    )
  )
    return { kind: 'flower', rank: 4 };

  // Compact suit + rank codes: m1/1m, w1/1w, c1/1c, p1/1p, d1/1d, s1/1s, b1/1b
  const shortA = low.match(/^([mwcpdsb])[-_]?([1-9])$/);
  const shortB = low.match(/^([1-9])[-_]?([mwcpdsb])$/);
  const pair = shortA
    ? { suit: shortA[1], rank: Number(shortA[2]) }
    : shortB
    ? { suit: shortB[2], rank: Number(shortB[1]) }
    : null;
  if (pair) {
    if (pair.suit === 'm' || pair.suit === 'w' || pair.suit === 'c')
      return { kind: 'wan', rank: pair.rank };
    if (pair.suit === 'p' || pair.suit === 'd')
      return { kind: 'dot', rank: pair.rank };
    return { kind: 'bam', rank: pair.rank };
  }

  // Word suit + rank codes: wan_1, char-3, dot2, tong_5, bam9, sou_7
  const longMatch = low.match(
    /^(wan|man|char|character|crak|dot|pin|circle|tong|bam|bamboo|sou|sok|stick)[-_]?([1-9])$/
  );
  if (longMatch) {
    const suit = longMatch[1];
    const rank = Number(longMatch[2]);
    if (['wan', 'man', 'char', 'character', 'crak'].includes(suit))
      return { kind: 'wan', rank };
    if (['dot', 'pin', 'circle', 'tong'].includes(suit))
      return { kind: 'dot', rank };
    return { kind: 'bam', rank };
  }

  return null;
}

function resolveTile(tile: string, label?: string): ParsedTile {
  return (
    parseSingleToken(tile) ??
    (label ? parseSingleToken(label) : null) ?? {
      kind: 'unknown',
      text: label || tile,
    }
  );
}

/* ---------- Reusable SVG Primitives ---------- */

function Dot({
  cx,
  cy,
  r,
  color,
}: {
  cx: number;
  cy: number;
  r: number;
  color: string;
}) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={color} />
      <circle cx={cx} cy={cy} r={r * 0.72} fill={IVORY_INNER} />
      <circle cx={cx} cy={cy} r={r * 0.52} fill={color} />
      <circle cx={cx} cy={cy} r={r * 0.22} fill={IVORY_INNER} />
    </g>
  );
}

function BigOneDot() {
  const petals = Array.from({ length: 12 }, (_, i) => {
    const angle = (i * Math.PI * 2) / 12;
    const cx = Number((30 + Math.cos(angle) * 14.2).toFixed(2));
    const cy = Number((40 + Math.sin(angle) * 14.2).toFixed(2));
    return (
      <circle
        key={i}
        cx={cx}
        cy={cy}
        r={2.15}
        fill={i % 2 === 0 ? GREEN : RED}
      />
    );
  });

  return (
    <g>
      <circle cx={30} cy={40} r={22} fill={BLUE} />
      <circle cx={30} cy={40} r={18.2} fill={IVORY_INNER} />
      {petals}
      <circle cx={30} cy={40} r={10.8} fill={GREEN} />
      <circle cx={30} cy={40} r={7.9} fill={IVORY_INNER} />
      <circle cx={30} cy={40} r={6} fill={RED} />
      <circle cx={30} cy={40} r={2.1} fill={IVORY_INNER} />
    </g>
  );
}

function Bamboo({
  x,
  y,
  h,
  color,
  rotate = 0,
}: {
  x: number;
  y: number;
  h: number;
  color: string;
  rotate?: number;
}) {
  const w = 6.2;
  const rx = w / 2;
  const top = y - h / 2;
  return (
    <g transform={rotate ? `rotate(${rotate} ${x} ${y})` : undefined}>
      <rect x={x - rx} y={top} width={w} height={h} rx={rx} fill={color} />
      <line
        x1={x}
        y1={top + 3.2}
        x2={x}
        y2={y - 2.3}
        stroke={IVORY_INNER}
        strokeWidth={1.2}
        strokeLinecap="round"
      />
      <line
        x1={x}
        y1={y + 2.3}
        x2={x}
        y2={top + h - 3.2}
        stroke={IVORY_INNER}
        strokeWidth={1.2}
        strokeLinecap="round"
      />
      <rect
        x={x - rx - 0.9}
        y={y - 1.3}
        width={w + 1.8}
        height={2.6}
        rx={1.2}
        fill={color}
        stroke={IVORY_INNER}
        strokeWidth={0.5}
      />
      <rect
        x={x - rx - 0.5}
        y={top + 0.5}
        width={w + 1}
        height={2.2}
        rx={1}
        fill={color}
      />
      <rect
        x={x - rx - 0.5}
        y={top + h - 2.7}
        width={w + 1}
        height={2.2}
        rx={1}
        fill={color}
      />
    </g>
  );
}

function BirdOneBam() {
  return (
    <g>
      {/* Tail feathers */}
      <path
        d="M27 52 L17 69"
        stroke={RED}
        strokeWidth={4.4}
        strokeLinecap="round"
      />
      <path
        d="M31 53 L30 71"
        stroke={GREEN}
        strokeWidth={4.2}
        strokeLinecap="round"
      />
      <path
        d="M35 51 L43 68"
        stroke={RED}
        strokeWidth={4.2}
        strokeLinecap="round"
      />
      <path
        d="M37 46 L48 56"
        stroke={GREEN}
        strokeWidth={3.6}
        strokeLinecap="round"
      />

      {/* Legs & feet */}
      <path
        d="M25 58 L22 65 M22 65 L19 66 M22 65 L24 67"
        stroke="#c47d17"
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <path
        d="M31 58 L34 65 M34 65 L37 66 M34 65 L32 67"
        stroke="#c47d17"
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />

      {/* Body */}
      <ellipse cx={30} cy={45} rx={11.5} ry={13.5} fill={GREEN} />
      <ellipse cx={26.5} cy={45.5} rx={6.8} ry={9.2} fill="#f4ebd4" />
      <path
        d="M29 36 C38 37, 42 45, 39 54 C33 52, 29 45, 29 36 Z"
        fill="#115230"
      />
      <path
        d="M33 41 L37 48 M35.5 39.5 L39 46"
        stroke={IVORY_INNER}
        strokeWidth={1.1}
        strokeLinecap="round"
      />

      {/* Red collar */}
      <path
        d="M21 33 Q28 37 35 32"
        stroke={RED}
        strokeWidth={2.6}
        strokeLinecap="round"
        fill="none"
      />

      {/* Crest */}
      <path
        d="M24 18 L21 12 M27.5 17 L28 11 M31 18.5 L34 13"
        stroke={RED}
        strokeWidth={2.4}
        strokeLinecap="round"
      />

      {/* Head & beak */}
      <circle cx={27.5} cy={25} r={8.2} fill={GREEN} />
      <path d="M20 23.5 L11.5 26.5 L20 29 Z" fill="#d9941c" />
      <circle cx={24.8} cy={23.2} r={2.3} fill={IVORY_INNER} />
      <circle cx={24.3} cy={23.2} r={1.2} fill={INK} />

      {/* Red belly accent */}
      <circle cx={25.5} cy={46} r={2.8} fill={RED} opacity={0.9} />
    </g>
  );
}

function FlowerCornerIcon({
  isSeason,
  rank,
  color,
}: {
  isSeason: boolean;
  rank: number;
  color: string;
}) {
  if (isSeason) {
    if (rank === 1) {
      return (
        <g transform="translate(46 65)" fill={color}>
          <circle cx={0} cy={-3.2} r={2} />
          <circle cx={3.1} cy={-1} r={2} />
          <circle cx={1.9} cy={2.6} r={2} />
          <circle cx={-1.9} cy={2.6} r={2} />
          <circle cx={-3.1} cy={-1} r={2} />
          <circle cx={0} cy={0} r={1.3} fill={IVORY_INNER} />
        </g>
      );
    }
    if (rank === 2) {
      return (
        <g transform="translate(46 65)" stroke={color} strokeWidth={1.3}>
          <circle cx={0} cy={0} r={3} fill={color} />
          <path
            d="M0 -5.5 V-4 M0 4 V5.5 M-5.5 0 H-4 M4 0 H5.5 M-3.9 -3.9 L-2.8 -2.8 M2.8 2.8 L3.9 3.9 M3.9 -3.9 L2.8 -2.8 M-2.8 2.8 L-3.9 3.9"
            strokeLinecap="round"
          />
        </g>
      );
    }
    if (rank === 3) {
      return (
        <g transform="translate(46 65)" fill={color}>
          <path d="M0 -5 L3.8 0 L0 5 L-3.8 0 Z" />
          <line x1={0} y1={-4} x2={0} y2={6} stroke={color} strokeWidth={1.2} />
        </g>
      );
    }
    return (
      <g
        transform="translate(46 65)"
        stroke={color}
        strokeWidth={1.4}
        strokeLinecap="round"
      >
        <path d="M0 -5 V5 M-4.5 -2.5 L4.5 2.5 M4.5 -2.5 L-4.5 2.5" />
      </g>
    );
  }

  // Flowers 梅蘭竹菊
  if (rank === 1) {
    return (
      <g transform="translate(46 65)" fill={color}>
        <circle cx={0} cy={-3.2} r={2} />
        <circle cx={3.1} cy={-1} r={2} />
        <circle cx={1.9} cy={2.6} r={2} />
        <circle cx={-1.9} cy={2.6} r={2} />
        <circle cx={-3.1} cy={-1} r={2} />
      </g>
    );
  }
  if (rank === 2) {
    return (
      <g
        transform="translate(46 65)"
        stroke={color}
        strokeWidth={1.6}
        fill="none"
        strokeLinecap="round"
      >
        <path d="M-4 4 Q-1 -2 4 -4" />
        <path d="M-4 4 Q0 0 4 2" />
      </g>
    );
  }
  if (rank === 3) {
    return (
      <g
        transform="translate(46 65)"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
      >
        <line x1={-2} y1={-4.5} x2={-2} y2={4.5} />
        <line x1={2.5} y1={-3.5} x2={2.5} y2={4.5} />
      </g>
    );
  }
  return (
    <g transform="translate(46 65)" fill={color}>
      <circle cx={0} cy={0} r={4.4} />
      <circle cx={0} cy={0} r={1.8} fill={IVORY_INNER} />
    </g>
  );
}

/* ---------- Tile Face Renderer ---------- */

function renderTileSvg(parsed: ParsedTile) {
  if (parsed.kind === 'wan') {
    return (
      <g fontFamily={CALLIGRAPHY_FONT} textAnchor="middle">
        <text x={30} y={35} fontSize={32} fontWeight={900} fill="#1d232a">
          {WAN_CHARS[parsed.rank]}
        </text>
        <text x={30} y={66} fontSize={29} fontWeight={900} fill={RED}>
          萬
        </text>
      </g>
    );
  }

  if (parsed.kind === 'dot') {
    switch (parsed.rank) {
      case 1:
        return <BigOneDot />;
      case 2:
        return (
          <>
            <Dot cx={30} cy={23} r={11} color={GREEN} />
            <Dot cx={30} cy={57} r={11} color={BLUE} />
          </>
        );
      case 3:
        return (
          <>
            <Dot cx={17} cy={17} r={9.2} color={BLUE} />
            <Dot cx={30} cy={40} r={9.2} color={RED} />
            <Dot cx={43} cy={63} r={9.2} color={GREEN} />
          </>
        );
      case 4:
        return (
          <>
            <Dot cx={18} cy={24} r={9.5} color={BLUE} />
            <Dot cx={42} cy={24} r={9.5} color={GREEN} />
            <Dot cx={18} cy={56} r={9.5} color={GREEN} />
            <Dot cx={42} cy={56} r={9.5} color={BLUE} />
          </>
        );
      case 5:
        return (
          <>
            <Dot cx={17} cy={19} r={8.2} color={BLUE} />
            <Dot cx={43} cy={19} r={8.2} color={GREEN} />
            <Dot cx={30} cy={40} r={8.2} color={RED} />
            <Dot cx={17} cy={61} r={8.2} color={GREEN} />
            <Dot cx={43} cy={61} r={8.2} color={BLUE} />
          </>
        );
      case 6:
        return (
          <>
            <Dot cx={19} cy={17} r={8.2} color={GREEN} />
            <Dot cx={41} cy={17} r={8.2} color={GREEN} />
            <Dot cx={19} cy={41} r={8.2} color={RED} />
            <Dot cx={41} cy={41} r={8.2} color={RED} />
            <Dot cx={19} cy={61} r={8.2} color={RED} />
            <Dot cx={41} cy={61} r={8.2} color={RED} />
          </>
        );
      case 7:
        return (
          <>
            <Dot cx={16} cy={15} r={6.8} color={GREEN} />
            <Dot cx={30} cy={21} r={6.8} color={GREEN} />
            <Dot cx={44} cy={27} r={6.8} color={GREEN} />
            <Dot cx={19} cy={45} r={7.4} color={RED} />
            <Dot cx={41} cy={45} r={7.4} color={RED} />
            <Dot cx={19} cy={64} r={7.4} color={RED} />
            <Dot cx={41} cy={64} r={7.4} color={RED} />
          </>
        );
      case 8:
        return (
          <>
            {[14, 31.3, 48.6, 66].map((y) => (
              <g key={y}>
                <Dot cx={19} cy={y} r={7.2} color={BLUE} />
                <Dot cx={41} cy={y} r={7.2} color={BLUE} />
              </g>
            ))}
          </>
        );
      case 9:
        return (
          <>
            {[14, 30, 46].map((x) => (
              <g key={x}>
                <Dot cx={x} cy={17} r={7.1} color={GREEN} />
                <Dot cx={x} cy={40} r={7.1} color={RED} />
                <Dot cx={x} cy={63} r={7.1} color={BLUE} />
              </g>
            ))}
          </>
        );
    }
  }

  if (parsed.kind === 'bam') {
    switch (parsed.rank) {
      case 1:
        return <BirdOneBam />;
      case 2:
        return (
          <>
            <Bamboo x={30} y={23} h={25} color={GREEN} />
            <Bamboo x={30} y={57} h={25} color={GREEN} />
          </>
        );
      case 3:
        return (
          <>
            <Bamboo x={30} y={23} h={24} color={GREEN} />
            <Bamboo x={19} y={57} h={24} color={GREEN} />
            <Bamboo x={41} y={57} h={24} color={GREEN} />
          </>
        );
      case 4:
        return (
          <>
            <Bamboo x={19} y={23} h={25} color={GREEN} />
            <Bamboo x={41} y={23} h={25} color={GREEN} />
            <Bamboo x={19} y={57} h={25} color={GREEN} />
            <Bamboo x={41} y={57} h={25} color={GREEN} />
          </>
        );
      case 5:
        return (
          <>
            <Bamboo x={16} y={22} h={23} color={GREEN} />
            <Bamboo x={44} y={22} h={23} color={GREEN} />
            <Bamboo x={30} y={40} h={23} color={RED} />
            <Bamboo x={16} y={58} h={23} color={GREEN} />
            <Bamboo x={44} y={58} h={23} color={GREEN} />
          </>
        );
      case 6:
        return (
          <>
            {[16, 30, 44].map((x) => (
              <g key={x}>
                <Bamboo x={x} y={23} h={24} color={GREEN} />
                <Bamboo x={x} y={57} h={24} color={GREEN} />
              </g>
            ))}
          </>
        );
      case 7:
        return (
          <>
            <Bamboo x={30} y={16} h={18} color={RED} />
            {[16, 30, 44].map((x) => (
              <g key={x}>
                <Bamboo x={x} y={39} h={18} color={GREEN} />
                <Bamboo x={x} y={63} h={18} color={GREEN} />
              </g>
            ))}
          </>
        );
      case 8:
        return (
          <>
            <Bamboo x={11} y={23} h={20} color={GREEN} />
            <Bamboo x={49} y={23} h={20} color={GREEN} />
            <Bamboo x={24.5} y={24} h={18} color={GREEN} rotate={24} />
            <Bamboo x={35.5} y={24} h={18} color={GREEN} rotate={-24} />

            <Bamboo x={11} y={57} h={20} color={GREEN} />
            <Bamboo x={49} y={57} h={20} color={GREEN} />
            <Bamboo x={24.5} y={56} h={18} color={GREEN} rotate={-24} />
            <Bamboo x={35.5} y={56} h={18} color={GREEN} rotate={24} />
          </>
        );
      case 9:
        return (
          <>
            {[17, 40, 63].map((y) => (
              <g key={y}>
                <Bamboo x={16} y={y} h={18} color={GREEN} />
                <Bamboo x={30} y={y} h={18} color={RED} />
                <Bamboo x={44} y={y} h={18} color={GREEN} />
              </g>
            ))}
          </>
        );
    }
  }

  if (parsed.kind === 'wind') {
    return (
      <text
        x={30}
        y={55}
        fontSize={44}
        fontWeight={900}
        fill={INK}
        textAnchor="middle"
        fontFamily={CALLIGRAPHY_FONT}
      >
        {WIND_CHARS[parsed.dir]}
      </text>
    );
  }

  if (parsed.kind === 'dragon') {
    if (parsed.which === 'C') {
      return (
        <text
          x={30}
          y={55}
          fontSize={45}
          fontWeight={900}
          fill={RED}
          textAnchor="middle"
          fontFamily={CALLIGRAPHY_FONT}
        >
          中
        </text>
      );
    }
    if (parsed.which === 'F') {
      return (
        <text
          x={30}
          y={55}
          fontSize={44}
          fontWeight={900}
          fill={GREEN}
          textAnchor="middle"
          fontFamily={CALLIGRAPHY_FONT}
        >
          發
        </text>
      );
    }
    return (
      <g fill="none" stroke={BLUE}>
        <rect x={10} y={10} width={40} height={60} rx={3.5} strokeWidth={3} />
        <rect x={15} y={15} width={30} height={50} rx={1.5} strokeWidth={1.3} />
        <path
          d="M10 10 L15 15 M50 10 L45 15 M10 70 L15 65 M50 70 L45 65"
          strokeWidth={1.3}
        />
      </g>
    );
  }

  if (parsed.kind === 'season' || parsed.kind === 'flower') {
    const isSeason = parsed.kind === 'season';
    const color = isSeason ? RED : '#164b8a';
    const ch = isSeason
      ? SEASON_CHARS[parsed.rank]
      : FLOWER_CHARS[parsed.rank];
    return (
      <g>
        <text
          x={13}
          y={21}
          fontSize={16}
          fontWeight={800}
          fill={color}
          textAnchor="middle"
          fontFamily="ui-sans-serif, system-ui, sans-serif"
        >
          {parsed.rank}
        </text>
        <text
          x={30}
          y={53}
          fontSize={36}
          fontWeight={900}
          fill={color}
          textAnchor="middle"
          fontFamily={CALLIGRAPHY_FONT}
        >
          {ch}
        </text>
        <FlowerCornerIcon isSeason={isSeason} rank={parsed.rank} color={color} />
      </g>
    );
  }

  if (parsed.kind === 'unknown') {
    return (
      <text
        x={30}
        y={48}
        fontSize={22}
        fontWeight={800}
        fill={INK}
        textAnchor="middle"
        fontFamily={CALLIGRAPHY_FONT}
      >
        {parsed.text.slice(0, 2)}
      </text>
    );
  }

  return null;
}

const SIZE_CLASSES: Record<NonNullable<MahjongTileProps['size']>, string> = {
  xs: 'w-[26px] h-[35px] sm:w-[30px] sm:h-[41px] rounded-[4px] sm:rounded-[5px]',
  sm: 'w-[30px] h-[41px] sm:w-[38px] sm:h-[51px] rounded-[5px] sm:rounded-[6px]',
  md: 'w-[30px] h-[41px] min-[400px]:w-[34px] min-[400px]:h-[46px] sm:w-[48px] sm:h-[64px] rounded-[5px] sm:rounded-[7px]',
  lg: 'w-[48px] h-[64px] sm:w-[58px] sm:h-[78px] rounded-[7px]',
};

export function MahjongTile({
  tile,
  label,
  faceDown = false,
  size = 'md',
  highlight = false,
  dimmed = false,
  className = '',
}: MahjongTileProps) {
  const depth = size === 'xs' ? 3 : size === 'sm' ? 4 : 5;

  if (faceDown) {
    return (
      <span
        role="img"
        aria-label="Face-down tile"
        style={{
          background:
            'linear-gradient(180deg, #34b57f 0%, #238c60 55%, #196b48 100%)',
          boxShadow: `inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -1px 2px rgba(0,0,0,0.22), 0 ${depth}px 0 #104931, 0 ${depth + 3}px 7px -2px rgba(0,0,0,0.42)`,
        }}
        className={`relative inline-flex shrink-0 select-none items-center justify-center border border-[#14583b] transition-transform duration-100 ${SIZE_CLASSES[size]} ${className}`}
      />
    );
  }

  const parsed = resolveTile(tile, label);

  return (
    <span
      role="img"
      aria-label={label || tile}
      style={{
        background:
          'linear-gradient(180deg, #fffdf8 0%, #fbf6ea 62%, #eee4ce 100%)',
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.96), inset 0 -1px 1px rgba(175,155,118,0.32), 0 2px 0 #d4c6aa, 0 ${depth}px 0 #1c6b49, 0 ${depth + 1}px 0 #124830, 0 ${depth + 4}px 8px -2px rgba(0,0,0,0.45)`,
      }}
      className={`relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden border border-[#d6c8ac] p-[1px] transition-transform duration-100 group-hover:-translate-y-0.5 group-active:translate-y-[2px] ${
        highlight ? 'ring-2 ring-amber-300 ring-offset-1 ring-offset-emerald-950' : ''
      } ${dimmed ? 'opacity-45 grayscale-[30%]' : ''} ${SIZE_CLASSES[size]} ${className}`}
    >
      <svg
        viewBox="0 0 60 80"
        className="block h-full w-full"
        aria-hidden="true"
      >
        {renderTileSvg(parsed)}
      </svg>
    </span>
  );
}