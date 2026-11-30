// Black Winnek · Último Dia — v2 (basic-3d-scene, vertical 1080×1920)
// Camera = stepTransform.inverse():
//   scale(1/s) rotateZ(-rz) rotateY(-ry) rotateX(-rx) translate3d(-x,-y,-z)
// Cards are laid out natively at 1:1 screen pixels; poses live only in POSES.
// Products/prices from winnek.com.br (captured 30/11/2026).
import React from 'react';
import { AbsoluteFill, Audio, Img, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';

export const FPS = 30;

// ── beat grid: tech-house ~123 BPM, file trimmed so frame 0 sits on a beat ──
const BEAT = 0.48762 * FPS; // 14.63 frames
const beatF = (n: number) => Math.round(n * BEAT);
export const DURATION = beatF(31); // ≈ 15.1s

// ── brand tokens (from winnek.com.br / original video) ──
const C = {
  bg: '#0B0C0B',
  card: '#121412',
  lime: '#B7EE2F',
  white: '#F5F6F2',
  dim: 'rgba(245,246,242,.62)',
  line: 'rgba(245,246,242,.10)',
  ink: '#0B0C0B',
};
const FONT = 'Inter, system-ui, sans-serif';

const CARD_W = 960;
const CARD_H = 1560;
const PERSP = 2600;
const OVER_S = 3.6;

// flights k=1..5 land on beats 6/11/16/21/26 (overview lands on the drop)
const FLIGHTS: [number, number][] = [
  [beatF(4), beatF(6)],
  [beatF(9), beatF(11)],
  [beatF(14), beatF(16)], // rz90 leg
  [beatF(19), beatF(21)],
  [beatF(23.8), beatF(26)], // → OVERVIEW
];
const LAND = [0, ...FLIGHTS.map((f) => f[1])];
const HOP = 0.3;
const PUSH = 0.015;

// ── math ──
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (t: number, a: number, b: number) => a + (b - a) * t;
const bezier = (x1: number, y1: number, x2: number, y2: number) => (x: number) => {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  let t = x;
  for (let i = 0; i < 8; i++) {
    const fx = ((ax * t + bx) * t + cx) * t - x;
    const d = (3 * ax * t + 2 * bx) * t + cx;
    if (Math.abs(d) < 1e-6) break;
    t -= fx / d;
  }
  return ((ay * t + by) * t + cy) * t;
};
const flyEase = bezier(0.62, 0, 0.16, 1);
const outCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const outQuart = (t: number) => 1 - Math.pow(1 - t, 4);
const outBack = (s = 1.7) => (t: number) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
const seg = (t: number, a: number, b: number, e: (x: number) => number = (x) => x) => e(clamp01((t - a) / (b - a)));
const mulberry32 = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const brl = (v: number) =>
  'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ── poses: compose the OVERVIEW poster first (screen coords), then solve world ──
type Pose = { x: number; y: number; z: number; rx: number; ry: number; rz: number; s: number };
const OV_SCREEN = [
  { sx: -290, sy: -660, z: 0, rx: 0, ry: 0, rz: 0 }, // 0 intro — origin, head-on
  { sx: 0, sy: -660, z: -650, rx: 0, ry: -38, rz: 0 }, // 1 bike — world turns left
  { sx: -175, sy: -235, z: -850, rx: 0, ry: 0, rz: 90 }, // 2 remo — frame lies on its side
  { sx: 250, sy: -235, z: -500, rx: -20, ry: 16, rz: 0 }, // 3 banco — pitch + yaw
  { sx: 290, sy: -660, z: -400, rx: 0, ry: 30, rz: 0 }, // 4 estação — world turns right
];
const O = { x: 290 * OVER_S, y: 660 * OVER_S };
const solve = (p: (typeof OV_SCREEN)[number]): Pose => {
  const f = PERSP / (PERSP - p.z / OVER_S);
  return { x: O.x + (p.sx * OVER_S) / f, y: O.y + (p.sy * OVER_S) / f, z: p.z, rx: p.rx, ry: p.ry, rz: p.rz, s: 1 };
};
const POSES: Pose[] = [...OV_SCREEN.map(solve), { x: O.x, y: O.y, z: 0, rx: 0, ry: 0, rz: 0, s: OVER_S }];
POSES[0] = { ...POSES[0], x: 0, y: 0 };
const N_CARDS = 5;

// ── camera ──
type Cam = Pose & { af: number; over: number };
const cameraAt = (t: number): Cam => {
  const cam: Pose = { ...POSES[0] };
  let af = 0;
  let hop = 0;
  FLIGHTS.forEach(([a, b], i) => {
    const f = seg(t, a, b, flyEase);
    af += f;
    const p = POSES[i + 1];
    (Object.keys(cam) as (keyof Pose)[]).forEach((k) => (cam[k] = lerp(f, cam[k], p[k])));
    hop = Math.max(hop, Math.sin(Math.PI * seg(t, a, b)));
  });
  let push = 0;
  for (let i = 0; i <= FLIGHTS.length; i++) {
    const land = LAND[i];
    const next = i < FLIGHTS.length ? FLIGHTS[i][0] : DURATION;
    const end = i < FLIGHTS.length ? FLIGHTS[i][1] : DURATION;
    if (t >= land && t <= end) {
      const pIn = seg(t, land, next, (x) => Math.sin((x * Math.PI) / 2));
      const pOut = i < FLIGHTS.length ? 1 - seg(t, FLIGHTS[i][0], FLIGHTS[i][1], flyEase) : 1;
      push = Math.max(push, pIn * pOut);
    }
  }
  const over = seg(t, FLIGHTS[4][0], FLIGHTS[4][1], flyEase);
  return { ...cam, s: cam.s * (1 + HOP * hop) * (1 - PUSH * push), af, over };
};

// ── 70 world-space dust motes ──
const DUST = (() => {
  const r = mulberry32(20261130);
  return Array.from({ length: 70 }, () => ({
    x: lerp(r(), -1500, 2700),
    y: lerp(r(), -1700, 3700),
    z: lerp(r(), -1500, 500),
    size: lerp(r(), 3, 9),
    a: lerp(r(), 0.25, 0.75),
    lime: r() < 0.35,
  }));
})();

// ════════════════════ kinetic type ════════════════════

// per-letter rise: y + tilt + blur → sharp, outBack overshoot
const Chars: React.FC<{ text: string; t: number; start: number; style?: React.CSSProperties; color?: string; stagger?: number }> = ({
  text, t, start, style, color, stagger = 1.1,
}) => {
  let k = 0;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: '0.24em', ...style }}>
      {text.split(' ').map((w, wi) => (
        <span key={wi} style={{ display: 'inline-flex', overflow: 'hidden', padding: '0.18em 0.04em 0.08em', margin: '-0.18em -0.04em -0.08em' }}>
          {Array.from(w).map((ch, ci) => {
            const s0 = start + k++ * stagger;
            const p = seg(t, s0, s0 + 16, outBack(1.5));
            const f = seg(t, s0, s0 + 12);
            return (
              <span
                key={ci}
                style={{
                  display: 'inline-block',
                  color,
                  transform: `translateY(${(1 - p) * 110}%) rotate(${(1 - f) * 10}deg)`,
                  opacity: f,
                  filter: f < 1 ? `blur(${(1 - f) * 10}px)` : undefined,
                }}
              >
                {ch}
              </span>
            );
          })}
        </span>
      ))}
    </div>
  );
};

// word fade-up for secondary copy
const Words: React.FC<{ text: string; t: number; start: number; style?: React.CSSProperties }> = ({ text, t, start, style }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: '0.28em', ...style }}>
    {text.split(' ').map((w, i) => {
      const p = seg(t, start + i * 2.2, start + i * 2.2 + 14, outCubic);
      return (
        <span key={i} style={{ display: 'inline-block', transform: `translateY(${(1 - p) * 26}px)`, opacity: p, filter: p < 1 ? `blur(${(1 - p) * 6}px)` : undefined }}>
          {w}
        </span>
      );
    })}
  </div>
);

// lime bar wipes in behind the word, text flips to ink
const Highlight: React.FC<{ text: string; t: number; start: number; size: number }> = ({ text, t, start, size }) => {
  const bar = seg(t, start, start + 10, outQuart);
  const ink = seg(t, start + 5, start + 9);
  return (
    <div style={{ position: 'relative', display: 'inline-block', padding: `0 ${size * 0.12}px`, marginLeft: -size * 0.12 }}>
      <div
        style={{
          position: 'absolute', left: 0, right: 0, top: '14%', bottom: '6%', background: C.lime, borderRadius: size * 0.06,
          transform: `scaleX(${bar})`, transformOrigin: 'left center',
        }}
      />
      <div style={{ position: 'relative' }}>
        <Chars text={text} t={t} start={start - 4} color={`rgb(${lerp(ink, 245, 11)},${lerp(ink, 246, 12)},${lerp(ink, 242, 11)})`} />
      </div>
    </div>
  );
};

// discount stamp: slams in oversized, rotates, shockwave ring
const Stamp: React.FC<{ t: number; start: number; pct: string; size?: number; small?: string; top?: string }> = ({ t, start, pct, size = 230, small = 'OFF', top }) => {
  const p = seg(t, start, start + 14, outBack(2.2));
  const f = seg(t, start, start + 6);
  const ring = seg(t, start + 4, start + 22, outCubic);
  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <div
        style={{
          position: 'absolute', inset: 0, borderRadius: '50%', border: `4px solid ${C.lime}`,
          transform: `scale(${1 + ring * 0.7})`, opacity: f * (1 - ring) * 0.8,
        }}
      />
      <div
        style={{
          position: 'absolute', inset: 0, borderRadius: '50%', background: C.lime, color: C.ink,
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          transform: `scale(${lerp(p, 2.4, 1)}) rotate(${lerp(p, -28, -10)}deg)`, opacity: f,
          boxShadow: '0 20px 60px rgba(183,238,47,.35)', fontFamily: FONT,
        }}
      >
        {top && <div style={{ fontSize: size * 0.11, fontWeight: 900, letterSpacing: 4, marginBottom: 2 }}>{top}</div>}
        <div style={{ fontSize: size * 0.33, fontWeight: 900, letterSpacing: -3, lineHeight: 0.9 }}>{pct}</div>
        <div style={{ fontSize: size * 0.13, fontWeight: 900, letterSpacing: 4 }}>{small}</div>
      </div>
    </div>
  );
};

// price counter rolls down from the old price, pops on settle
const Counter: React.FC<{ t: number; start: number; from: number; to: number; style?: React.CSSProperties }> = ({ t, start, from, to, style }) => {
  const p = seg(t, start, start + 13, outQuart);
  const show = seg(t, start - 2, start + 4);
  const pop = seg(t, start + 12, start + 22);
  const sc = 1 + Math.sin(pop * Math.PI) * 0.06;
  return (
    <div style={{ ...style, opacity: show, transform: `scale(${sc})`, transformOrigin: 'left center', fontVariantNumeric: 'tabular-nums' }}>
      {brl(lerp(p, from, to))}
    </div>
  );
};

// ════════════════════ cards ════════════════════

type Product = {
  kicker: string;
  title: [string, string];
  img: string;
  ar: number; // image aspect (w/h)
  from: number;
  to: number;
  pct: string;
  chips: [string, string];
};
const PRODUCTS: Product[] = [
  { kicker: 'SPINNING', title: ['BIKE', 'ENDURO'], img: 'prod-bike.png', ar: 883 / 977, from: 2858.72, to: 1398.6, pct: '-46%', chips: ['Roda de inércia 20 kg', 'Bluetooth'] },
  { kicker: 'REMO MAGNÉTICO', title: ['IRON', 'MOVE'], img: 'prod-remo.png', ar: 1078 / 839, from: 2800, to: 1337.4, pct: '-47%', chips: ['16 níveis', 'Dobrável'] },
  { kicker: 'MUSCULAÇÃO', title: ['TITAN', 'BENCH'], img: 'prod-banco.png', ar: 928 / 1100, from: 2000, to: 689.4, pct: '-62%', chips: ['Voador + leg', 'Até 120 kg'] },
  { kicker: 'ESTAÇÃO DE TREINO', title: ['TITAN', 'COMPACT'], img: 'prod-estacao.png', ar: 660 / 1100, from: 7000, to: 3149.97, pct: '-50%', chips: ['50 kg de carga', 'Banco Scott'] },
];

const CardShell: React.FC<{ i: number; t: number; children: React.ReactNode }> = ({ i, t, children }) => {
  const dwellEnd = i < FLIGHTS.length ? FLIGHTS[i][0] : DURATION;
  const pulse = 0.5 + 0.5 * Math.sin((t / BEAT) * Math.PI * 2);
  return (
    <div
      style={{
        position: 'absolute', inset: 0, borderRadius: 44, overflow: 'hidden', fontFamily: FONT, color: C.white,
        background: `linear-gradient(170deg, #191c18 0%, ${C.card} 45%, #0a0b0a 100%)`,
        border: `1px solid ${C.line}`,
        boxShadow: '0 70px 160px rgba(0,0,0,.7), inset 0 1px 0 rgba(255,255,255,.07)',
      }}
    >
      {/* fine grid texture */}
      <div
        style={{
          position: 'absolute', inset: 0, opacity: 0.35,
          backgroundImage: `linear-gradient(${C.line} 1px, transparent 1px), linear-gradient(90deg, ${C.line} 1px, transparent 1px)`,
          backgroundSize: '80px 80px',
          WebkitMaskImage: 'radial-gradient(ellipse 70% 50% at 50% 50%, #000 0%, transparent 75%)',
        }}
      />
      {/* header */}
      <div style={{ position: 'absolute', left: 64, right: 64, top: 64, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Img src={staticFile('logo-lime.png')} style={{ height: 36 }} />
        <div
          style={{
            display: 'flex', alignItems: 'center', gap: 12, padding: '12px 22px', borderRadius: 999,
            border: `1px solid rgba(183,238,47,.35)`, fontSize: 22, fontWeight: 800, letterSpacing: 3,
          }}
        >
          <div style={{ width: 12, height: 12, borderRadius: 6, background: C.lime, boxShadow: `0 0 ${8 + pulse * 14}px ${C.lime}`, opacity: 0.6 + pulse * 0.4 }} />
          BLACK WINNEK
        </div>
      </div>
      {children}
      {/* progress: current segment fills during dwell */}
      <div style={{ position: 'absolute', left: 64, right: 64, bottom: 56, display: 'flex', gap: 12 }}>
        {Array.from({ length: N_CARDS }, (_, k) => {
          const fill = k < i ? 1 : k > i ? 0 : seg(t, LAND[i], dwellEnd);
          return (
            <div key={k} style={{ flex: 1, height: 6, borderRadius: 3, background: 'rgba(245,246,242,.12)', overflow: 'hidden' }}>
              <div style={{ width: `${fill * 100}%`, height: '100%', background: C.lime }} />
            </div>
          );
        })}
      </div>
    </div>
  );
};

// lit stage: spotlight + lime floor glow + reflection; product pops & floats
const Stage: React.FC<{ img: string; ar: number; t: number; start: number; top: number; height: number }> = ({ img, ar, t, start, top, height }) => {
  const w = Math.min(820, 600 * ar);
  const p = seg(t, start, start + 20, outBack(1.3));
  const f = seg(t, start, start + 10);
  const bob = Math.sin((t - start) / 22) * 8;
  const sweep = seg(t, start + 10, start + 34, outCubic);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top, height }}>
      <div
        style={{
          position: 'absolute', left: '50%', top: '46%', width: 980, height: 980, marginLeft: -490, marginTop: -490, borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(220,230,205,.30) 0%, rgba(150,170,130,.12) 35%, transparent 68%)',
          opacity: 0.4 + f * 0.6,
        }}
      />
      <div
        style={{
          position: 'absolute', left: '50%', bottom: 40, width: 760, height: 120, marginLeft: -380, borderRadius: '50%',
          background: 'radial-gradient(ellipse, rgba(183,238,47,.35) 0%, rgba(183,238,47,.08) 45%, transparent 70%)',
          opacity: f,
        }}
      />
      {/* light sweep across the stage */}
      <div
        style={{
          position: 'absolute', top: 0, bottom: 0, width: 220, left: lerp(sweep, -300, 1100),
          background: 'linear-gradient(90deg, transparent, rgba(255,255,255,.08), transparent)', transform: 'skewX(-18deg)',
          opacity: sweep > 0 && sweep < 1 ? 1 : 0,
        }}
      />
      <div
        style={{
          position: 'absolute', left: '50%', bottom: 70, width: w, marginLeft: -w / 2,
          transform: `translateY(${(1 - p) * 140 + bob}px) scale(${lerp(p, 0.82, 1)})`, opacity: f, transformOrigin: '50% 100%',
        }}
      >
        <Img src={staticFile(img)} style={{ width: '100%', display: 'block', filter: 'drop-shadow(0 30px 40px rgba(0,0,0,.65)) brightness(1.18) contrast(1.05)' }} />
        <Img
          src={staticFile(img)}
          style={{
            position: 'absolute', left: 0, top: '100%', width: '100%', display: 'block', transform: 'scaleY(-1)', marginTop: 4, opacity: 0.16,
            WebkitMaskImage: 'linear-gradient(0deg, #000 0%, transparent 28%)', filter: 'blur(2px) brightness(1.2)',
          }}
        />
      </div>
    </div>
  );
};

const ProductCard: React.FC<{ i: number; t: number }> = ({ i, t }) => {
  const d = PRODUCTS[i - 1];
  const r = LAND[i] - 8; // reveal 8f before landing, once
  return (
    <CardShell i={i} t={t}>
      <Words text={d.kicker} t={t} start={r} style={{ position: 'absolute', left: 64, top: 168, fontSize: 30, fontWeight: 800, letterSpacing: 6, color: C.lime }} />
      <div style={{ position: 'absolute', left: 60, right: 40, top: 214, fontSize: 138, fontWeight: 900, lineHeight: 0.9, letterSpacing: -4 }}>
        <Chars text={d.title[0]} t={t} start={r + 1} />
        <Chars text={d.title[1]} t={t} start={r + 5} />
      </div>
      <Stage img={d.img} ar={d.ar} t={t} start={r + 2} top={470} height={680} />
      <div style={{ position: 'absolute', right: 50, top: 470 }}>
        <Stamp t={t} start={r + 12} pct={d.pct} size={210} />
      </div>
      <div style={{ position: 'absolute', left: 64, right: 64, top: 1150 }}>
        <div style={{ position: 'relative', display: 'inline-block', fontSize: 38, fontWeight: 600, color: C.dim, opacity: seg(t, r + 4, r + 10) }}>
          de {brl(d.from)}
          <div
            style={{
              position: 'absolute', left: -4, top: '52%', height: 4, background: C.lime, borderRadius: 2,
              width: `calc(${seg(t, r + 9, r + 16, outCubic) * 100}% + 8px)`,
            }}
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, marginTop: 2, whiteSpace: 'nowrap' }}>
          <Counter t={t} start={r + 9} from={d.from} to={d.to} style={{ fontSize: 116, fontWeight: 900, letterSpacing: -4, whiteSpace: 'nowrap' }} />
          <div style={{ fontSize: 36, fontWeight: 800, color: C.lime, opacity: seg(t, r + 20, r + 26) }}>no Pix</div>
        </div>
        <div style={{ display: 'flex', gap: 14, marginTop: 26 }}>
          {d.chips.map((c, k) => {
            const p = seg(t, r + 16 + k * 4, r + 30 + k * 4, outCubic);
            return (
              <div
                key={k}
                style={{
                  padding: '14px 24px', borderRadius: 999, border: `1px solid rgba(245,246,242,.22)`, fontSize: 30, fontWeight: 600,
                  transform: `translateX(${(1 - p) * -40}px)`, opacity: p, background: 'rgba(255,255,255,.03)',
                }}
              >
                {c}
              </div>
            );
          })}
        </div>
      </div>
    </CardShell>
  );
};

const IntroCard: React.FC<{ t: number }> = ({ t }) => {
  const r = 3;
  return (
    <CardShell i={0} t={t}>
      <Words text="BLACK WINNEK" t={t} start={r} style={{ position: 'absolute', left: 64, top: 160, fontSize: 34, fontWeight: 800, letterSpacing: 8, color: C.lime }} />
      <div style={{ position: 'absolute', left: 58, right: 40, top: 236, fontSize: 228, fontWeight: 900, lineHeight: 0.92, letterSpacing: -8 }}>
        <Chars text="ÚLTIMO" t={t} start={r + 2} stagger={1.6} />
        <Highlight text="DIA." t={t} start={r + 14} size={228} />
      </div>
      {/* fan of products */}
      {PRODUCTS.map((p, k) => {
        const pos = [
          { x: 30, h: 380, rot: -4 },
          { x: 215, h: 270, rot: 0 },
          { x: 470, h: 350, rot: 3 },
          { x: 690, h: 410, rot: 2 },
        ][k];
        const s0 = r + 18 + k * 3;
        const a = seg(t, s0, s0 + 18, outBack(1.4));
        const f = seg(t, s0, s0 + 8);
        const bob = Math.sin((t + k * 9) / 20) * 6;
        return (
          <Img
            key={k}
            src={staticFile(p.img)}
            style={{
              position: 'absolute', left: pos.x, top: 1150 - pos.h, height: pos.h, opacity: f,
              transform: `translateY(${(1 - a) * 160 + bob}px) rotate(${pos.rot}deg) scale(${lerp(a, 0.7, 1)})`,
              filter: 'drop-shadow(0 30px 30px rgba(0,0,0,.6)) brightness(1.2)', transformOrigin: '50% 100%',
            }}
          />
        );
      })}
      <div
        style={{
          position: 'absolute', left: '50%', top: 1060, width: 900, height: 140, marginLeft: -450, borderRadius: '50%',
          background: 'radial-gradient(ellipse, rgba(183,238,47,.28) 0%, transparent 70%)', opacity: seg(t, r + 18, r + 30),
        }}
      />
      <div style={{ position: 'absolute', right: 60, top: 560 }}>
        <Stamp t={t} start={r + 26} pct="62%" top="ATÉ" small="OFF" size={250} />
      </div>
      <div style={{ position: 'absolute', left: 64, right: 64, top: 1230 }}>
        <Words text="Termina hoje, às 23h59." t={t} start={r + 26} style={{ fontSize: 56, fontWeight: 800 }} />
        <Words text="Os melhores preços do ano." t={t} start={r + 31} style={{ fontSize: 34, fontWeight: 500, color: C.dim, marginTop: 14 }} />
      </div>
    </CardShell>
  );
};

// ── OVERVIEW end plate (native 1080×1920, hung in world at ×OVER_S) ──
const OverviewPlate: React.FC<{ t: number }> = ({ t }) => {
  const [a, b] = FLIGHTS[4];
  const show = seg(t, (a + b) / 2, b, outCubic);
  const s = b - 6;
  const cta = seg(t, s + 22, s + 36, outBack(1.6));
  const shine = ((t - (s + 36)) % 40) / 40;
  return (
    <div style={{ position: 'absolute', inset: 0, fontFamily: FONT, color: C.white, opacity: show }}>
      <div style={{ position: 'absolute', left: 90, right: 90, top: 1010 }}>
        <div style={{ opacity: seg(t, s, s + 10), transform: `translateY(${(1 - seg(t, s, s + 14, outCubic)) * 20}px)`, marginBottom: 30 }}>
          <Img src={staticFile('logo-lime.png')} style={{ height: 52 }} />
        </div>
        <div style={{ fontSize: 176, fontWeight: 900, lineHeight: 0.92, letterSpacing: -6 }}>
          <Chars text="ÚLTIMO" t={t} start={s + 3} stagger={1.4} />
          <Highlight text="DIA." t={t} start={s + 12} size={176} />
        </div>
        <Words text="Até 62% OFF em aparelhos fitness." t={t} start={s + 16} style={{ fontSize: 46, fontWeight: 700, marginTop: 30 }} />
        <div
          style={{
            position: 'relative', overflow: 'hidden', marginTop: 46, display: 'inline-flex', alignItems: 'center', gap: 16,
            padding: '28px 48px', borderRadius: 999, background: C.lime, color: C.ink, fontSize: 44, fontWeight: 900,
            transform: `scale(${lerp(cta, 0.6, 1)})`, opacity: seg(t, s + 22, s + 28), transformOrigin: 'left center',
            boxShadow: '0 24px 70px rgba(183,238,47,.35)',
          }}
        >
          Compre em winnek.com.br →
          <div
            style={{
              position: 'absolute', top: 0, bottom: 0, width: 140, left: `${lerp(shine < 0 ? 0 : shine, -30, 130)}%`,
              background: 'linear-gradient(90deg, transparent, rgba(255,255,255,.75), transparent)', transform: 'skewX(-20deg)',
              opacity: t > s + 36 ? 1 : 0,
            }}
          />
        </div>
        <Words text="Termina hoje, às 23h59." t={t} start={s + 30} style={{ fontSize: 36, fontWeight: 500, color: C.dim, marginTop: 34 }} />
      </div>
    </div>
  );
};

// ════════════════════ scene ════════════════════

const Scene: React.FC<{ t: number }> = ({ t }) => {
  const cam = cameraAt(t);
  const W = 1080, H = 1920;
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse 85% 60% at 50% 40%, #1a1e17 0%, ${C.bg} 72%)`,
        perspective: `${PERSP}px`,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, transformStyle: 'preserve-3d',
          transform: `scale(${1 / cam.s}) rotateZ(${-cam.rz}deg) rotateY(${-cam.ry}deg) rotateX(${-cam.rx}deg) translate3d(${-cam.x}px,${-cam.y}px,${-cam.z}px)`,
        }}
      >
        {DUST.map((d, k) => (
          <div
            key={`d${k}`}
            style={{
              position: 'absolute', left: -d.size / 2, top: -d.size / 2, width: d.size, height: d.size, borderRadius: '50%',
              background: d.lime ? C.lime : C.white, opacity: d.a * 0.6,
              boxShadow: d.lime ? `0 0 ${d.size * 2}px rgba(183,238,47,.5)` : 'none',
              transform: `translate3d(${d.x}px,${d.y}px,${d.z}px)`,
            }}
          />
        ))}
        {POSES.slice(0, N_CARDS).map((p, i) => {
          const focus = 1 - Math.min(1, Math.abs(cam.af - i));
          const opacity = lerp(cam.over, 0.22 + 0.78 * focus, 0.85);
          const blur = lerp(cam.over, 7 * (1 - focus), 0);
          return (
            <div
              key={i}
              style={{
                position: 'absolute', left: -CARD_W / 2, top: -CARD_H / 2, width: CARD_W, height: CARD_H,
                transform: `translate3d(${p.x}px,${p.y}px,${p.z}px) rotateX(${p.rx}deg) rotateY(${p.ry}deg) rotateZ(${p.rz}deg) scale(${p.s})`,
                opacity, filter: blur > 0.05 ? `blur(${blur}px)` : undefined,
              }}
            >
              {i === 0 ? <IntroCard t={t} /> : <ProductCard i={i} t={t} />}
            </div>
          );
        })}
        {t > (FLIGHTS[4][0] + FLIGHTS[4][1]) / 2 && (
          <div
            style={{
              position: 'absolute', left: -W / 2, top: -H / 2, width: W, height: H,
              transform: `translate3d(${POSES[5].x}px,${POSES[5].y}px,0px) scale(${OVER_S})`,
            }}
          >
            <OverviewPlate t={t} />
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};

const camShift = (t0: number, t1: number) => {
  const a = cameraAt(t0), b = cameraAt(t1);
  const d = Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * 0.5) / Math.min(a.s, b.s);
  const r = (Math.abs(a.rz - b.rz) + Math.abs(a.ry - b.ry) + Math.abs(a.rx - b.rx)) * 12;
  const s = Math.abs(a.s - b.s) * 900;
  return d + r + s;
};

// ── sound: declarative cue sheet, pinned to frames ──
const SFX_GAIN = 0.65; // keep SFX under the music bed
const SFX: { from: number; src: string; volume: number }[] = [
  { from: 4, src: 'hit-fast-exciting.mp3', volume: 0.35 }, // ÚLTIMO slams in
  { from: 17, src: 'sweep-short.mp3', volume: 0.45 }, // lime bar wipes behind DIA.
  { from: 29, src: 'bass-hit-short.mp3', volume: 0.5 }, // ATÉ 62% stamp
  ...FLIGHTS.slice(0, 4).map(([a]) => ({ from: a - 3, src: 'air-woosh-quick.mp3', volume: 0.5 })), // camera flights
  ...[1, 2, 3, 4].map((i) => ({ from: LAND[i] + 4, src: 'bass-hit-short.mp3', volume: 0.42 })), // discount stamps
  { from: FLIGHTS[4][1] - 146, src: 'riser-cine.mp3', volume: 0.22 }, // build into the drop
  { from: FLIGHTS[4][0] - 3, src: 'air-whoosh-powerful.mp3', volume: 0.55 }, // pull back to overview
  { from: FLIGHTS[4][1], src: 'impact-cine-big.mp3', volume: 0.38 }, // land on the drop
  { from: FLIGHTS[4][1] + 30, src: 'shimmer-sparkle-sweep.mp3', volume: 0.3 }, // CTA shine
];

export const BlackWinnek3D: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => {
  const frame = useCurrentFrame();
  const SHUTTER = 0.5;
  const inFlight = FLIGHTS.some(([a, b]) => frame > a && frame < b + 1);
  const n = inFlight ? Math.max(1, Math.min(8, Math.ceil(camShift(frame - SHUTTER, frame) / 6))) : 1;
  const audio = (
    <>
      {bgm && (
        <Audio
          src={staticFile('audio/bgm.mp3')}
          volume={(f) => interpolate(f, [0, 8, DURATION - 40, DURATION], [0, 0.62, 0.62, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}
        />
      )}
      {SFX.map((s, k) => (
        <Sequence key={k} from={Math.max(0, s.from)} layout="none">
          <Audio src={staticFile(`audio/${s.src}`)} volume={s.volume * SFX_GAIN} />
        </Sequence>
      ))}
    </>
  );
  if (n === 1)
    return (
      <AbsoluteFill>
        <Scene t={frame} />
        {audio}
      </AbsoluteFill>
    );
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      {Array.from({ length: n }, (_, k) => (
        <AbsoluteFill key={k} style={{ opacity: 1 / (k + 1) }}>
          <Scene t={frame - (SHUTTER * k) / Math.max(1, n - 1)} />
        </AbsoluteFill>
      ))}
      {audio}
    </AbsoluteFill>
  );
};
