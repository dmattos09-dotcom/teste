// Black Winnek · Último Dia — basic-3d-scene (impress.js 式空间步进), 竖版 1080×1920
// 核心配方：camera = stepTransform.inverse()
//   scale(1/s) rotateZ(-rz) rotateY(-ry) rotateX(-rx) translate3d(-x,-y,-z)
// 卡片原生 1:1 排版（对齐屏幕像素）；姿态只写在 POSES 表里。
import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';

export const FPS = 30;
export const DURATION = 390; // 13s

// ── brand tokens（从原片取色）──
const C = {
  bg: '#101010',
  lime: '#B7EE2F',
  white: '#F4F4F2',
  dim: 'rgba(244,244,242,.72)',
  line: 'rgba(244,244,242,.16)',
};
const FONT = 'Inter, "Inter Display", system-ui, sans-serif';

const CARD_W = 960;
const CARD_H = 1560;
const PERSP = 2600;
const OVER_S = 3.4;

// ── 时间线（帧）：五站四段飞行 ──
const FLIGHTS: [number, number][] = [
  [60, 90],
  [144, 174], // rz90 段
  [222, 252],
  [306, 338], // → OVERVIEW
];
const HOP = 0.3; // 飞行中相机额外拉远
const PUSH = 0.015; // 停留段缓推

// ── 数学 ──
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
const seg = (t: number, a: number, b: number, e: (x: number) => number = (x) => x) => e(clamp01((t - a) / (b - a)));
const mulberry32 = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// ── 站点姿态：先定 OVERVIEW 海报构图（屏幕坐标），再反解世界坐标 ──
// 世界点在 overview 相机下的屏幕位置 = (p - O)/s × PERSP/(PERSP - (pz - Oz)/s)
type Pose = { x: number; y: number; z: number; rx: number; ry: number; rz: number; s: number };
const OV_SCREEN = [
  { sx: -175, sy: -640, z: 0, rx: 0, ry: 0, rz: 0 }, // 01 Último dia：原点正视
  { sx: 185, sy: -640, z: -650, rx: 0, ry: -38, rz: 0 }, // 02 Spin Force：世界左转
  { sx: -165, sy: -150, z: -850, rx: 0, ry: 0, rz: 90 }, // 03 Esteira：画框侧躺
  { sx: 215, sy: -110, z: -500, rx: -22, ry: 16, rz: 0 }, // 04 Kettlebell：俯仰 + 侧转
];
const O = { x: 175 * OVER_S, y: 640 * OVER_S }; // 让 01 落在原点
const solve = (p: (typeof OV_SCREEN)[number]): Pose => {
  const f = PERSP / (PERSP - p.z / OVER_S);
  return { x: O.x + (p.sx * OVER_S) / f, y: O.y + (p.sy * OVER_S) / f, z: p.z, rx: p.rx, ry: p.ry, rz: p.rz, s: 1 };
};
const POSES: Pose[] = [...OV_SCREEN.map(solve), { x: O.x, y: O.y, z: 0, rx: 0, ry: 0, rz: 0, s: OVER_S }];
POSES[0] = { ...POSES[0], x: 0, y: 0 };

// ── 相机 ──
type Cam = Pose & { af: number; over: number };
const cameraAt = (t: number): Cam => {
  const cam: Pose = { ...POSES[0] };
  let af = 0;
  let hop = 0;
  for (let i = 0; i < FLIGHTS.length; i++) {
    const [a, b] = FLIGHTS[i];
    const f = seg(t, a, b, flyEase);
    af += f;
    const p = POSES[i + 1];
    (Object.keys(cam) as (keyof Pose)[]).forEach((k) => (cam[k] = lerp(f, cam[k], p[k])));
    const lin = seg(t, a, b);
    hop = Math.max(hop, Math.sin(Math.PI * lin));
  }
  // 停留缓推：落地后推近 1.5%，下一段起飞时同曲线还原
  let push = 0;
  for (let i = 0; i <= FLIGHTS.length; i++) {
    const land = i === 0 ? 0 : FLIGHTS[i - 1][1];
    const next = i < FLIGHTS.length ? FLIGHTS[i][0] : DURATION;
    if (t >= land && t <= (i < FLIGHTS.length ? FLIGHTS[i][1] : DURATION)) {
      const pIn = seg(t, land, next, (x) => Math.sin((x * Math.PI) / 2));
      const pOut = i < FLIGHTS.length ? 1 - seg(t, FLIGHTS[i][0], FLIGHTS[i][1], flyEase) : 1;
      push = Math.max(push, pIn * pOut);
    }
  }
  const over = seg(t, FLIGHTS[3][0], FLIGHTS[3][1], flyEase);
  return { ...cam, s: cam.s * (1 + HOP * hop) * (1 - PUSH * push), af, over };
};

// ── 尘埃：70 颗真 3D 粒子挂在世界坐标 ──
const DUST = (() => {
  const r = mulberry32(20261130);
  return Array.from({ length: 70 }, () => ({
    x: lerp(r(), -1400, 2600),
    y: lerp(r(), -1600, 3600),
    z: lerp(r(), -1500, 500),
    size: lerp(r(), 3, 9),
    a: lerp(r(), 0.25, 0.75),
    lime: r() < 0.3,
  }));
})();

// ── 文字：逐词自下而上升起 ──
const Words: React.FC<{ text: string; t: number; start: number; style: React.CSSProperties; color?: (i: number) => string }> = ({
  text, t, start, style, color,
}) => (
  <div style={{ ...style, display: 'flex', flexWrap: 'wrap', columnGap: '0.26em' }}>
    {text.split(' ').map((w, i) => {
      const p = seg(t, start + i * 3, start + i * 3 + 14, outCubic);
      return (
        <span key={i} style={{ display: 'inline-block', overflow: 'hidden', paddingTop: '0.16em', marginTop: '-0.16em', paddingBottom: '0.06em' }}>
          <span
            style={{
              display: 'inline-block',
              transform: `translateY(${(1 - p) * 105}%)`,
              opacity: p,
              color: color ? color(i) : undefined,
            }}
          >
            {w}
          </span>
        </span>
      );
    })}
  </div>
);

// ── 卡片内容 ──
type CardDef = {
  num: string;
  title: string;
  titleSize: number;
  sub: string;
  img: string;
  imgH: number;
  kicker?: string;
  price?: string;
  foot: string;
  titleColor?: (i: number) => string;
};
const CARDS: CardDef[] = [
  {
    num: '01', title: 'ÚLTIMO DIA.', titleSize: 196, sub: 'Black Winnek', img: 'hero.jpg', imgH: 760,
    foot: 'Termina hoje, às 23h59.', titleColor: (i) => (i === 1 ? C.lime : C.white),
  },
  {
    num: '02', title: 'SPIN FORCE', titleSize: 132, sub: 'Roda de inércia de 13 kg', img: 'spin.jpg', imgH: 640,
    kicker: '49% OFF', price: 'R$ 989,01', foot: 'no Pix • 6x de R$ 183,15 sem juros',
  },
  {
    num: '03', title: 'ESTEIRA RUSH', titleSize: 108, sub: 'Dobrável para guardar em casa.', img: 'esteira.jpg', imgH: 680,
    price: 'Seu cardio em casa.', foot: '',
  },
  {
    num: '04', title: 'KETTLEBELL', titleSize: 132, sub: '4 kg + corda de pular', img: 'kettle.jpg', imgH: 660,
    kicker: 'OS DOIS POR', price: 'R$ 89,05', foot: 'Acesse o site da Winnek.',
  },
];
const LAND = [0, ...FLIGHTS.map((f) => f[1])];

const Card: React.FC<{ i: number; t: number; af: number }> = ({ i, t, af }) => {
  const c = CARDS[i];
  const reveal = i === 0 ? 6 : LAND[i] - 8; // 落地前 8f 起字（只揭示一次）
  const dwellEnd = i < FLIGHTS.length ? FLIGHTS[i][0] : DURATION;
  const priceIsLine = !c.kicker && c.price;
  return (
    <div
      style={{
        position: 'absolute', inset: 0, borderRadius: 34, overflow: 'hidden', background: C.bg,
        border: `1px solid ${C.line}`, fontFamily: FONT, color: C.white,
        boxShadow: '0 60px 140px rgba(0,0,0,.65), inset 0 1px 0 rgba(255,255,255,.08)',
      }}
    >
      {/* 被卡边裁切的细章节号 */}
      <div
        style={{
          position: 'absolute', right: -60, bottom: -150, fontSize: 560, fontWeight: 100, lineHeight: 1,
          letterSpacing: -20, color: 'transparent', WebkitTextStroke: `2px rgba(183,238,47,.22)`,
        }}
      >
        {c.num}
      </div>
      {/* header */}
      <div style={{ position: 'absolute', left: 64, right: 64, top: 58, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Img src={staticFile('logo.png')} style={{ height: 64 }} />
        <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: 3 }}>BLACK WINNEK</div>
      </div>
      <div style={{ position: 'absolute', left: 64, right: 64, top: 150, height: 1, background: C.line }} />
      {/* title */}
      <Words
        text={c.title}
        t={t}
        start={reveal}
        color={c.titleColor}
        style={{
          position: 'absolute', left: 60, right: 40, top: 178, fontSize: c.titleSize, fontWeight: 900,
          lineHeight: 0.92, letterSpacing: -2,
        }}
      />
      {/* photo */}
      <div
        style={{
          position: 'absolute', left: 0, right: 0, top: i === 0 ? 560 : 400, height: c.imgH,
          WebkitMaskImage: 'linear-gradient(180deg,transparent 0,#000 9%,#000 86%,transparent 100%)',
        }}
      >
        <Img src={staticFile(c.img)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </div>
      {i !== 0 && (
        <Words text={c.sub} t={t} start={reveal + 6} style={{ position: 'absolute', left: 64, right: 64, top: 340, fontSize: 40, fontWeight: 500, color: C.dim }} />
      )}
      {/* bottom block */}
      <div style={{ position: 'absolute', left: 64, right: 64, bottom: 120 }}>
        {i === 0 && <Words text={c.sub} t={t} start={reveal + 10} style={{ fontSize: 64, fontWeight: 800, marginBottom: 6 }} />}
        {c.kicker && (
          <Words text={c.kicker} t={t} start={reveal + 8} style={{ fontSize: 46, fontWeight: 900, color: C.lime, letterSpacing: 2 }} />
        )}
        {c.price && (
          <Words
            text={c.price}
            t={t}
            start={reveal + 11}
            style={{ fontSize: priceIsLine ? 72 : 128, fontWeight: 900, lineHeight: 1.02, letterSpacing: priceIsLine ? -1 : -3 }}
          />
        )}
        {c.foot && <Words text={c.foot} t={t} start={reveal + 15} style={{ fontSize: 38, fontWeight: 500, color: C.dim, marginTop: 10 }} />}
      </div>
      {/* 进度线：当前段在停留中填满 */}
      <div style={{ position: 'absolute', left: 64, right: 64, bottom: 56, display: 'flex', gap: 12 }}>
        {CARDS.map((_, k) => {
          const fill = k < i ? 1 : k > i ? 0 : seg(t, LAND[i], dwellEnd);
          return (
            <div key={k} style={{ flex: 1, height: 6, borderRadius: 3, background: 'rgba(244,244,242,.14)', overflow: 'hidden' }}>
              <div style={{ width: `${fill * 100}%`, height: '100%', background: C.lime }} />
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ── OVERVIEW 落版牌（以 1080×1920 原生排版，挂在世界里放大 OVER_S 倍）──
const OverviewPlate: React.FC<{ t: number }> = ({ t }) => {
  const [a, b] = FLIGHTS[3];
  const show = seg(t, (a + b) / 2, b, outCubic); // 飞行过半才显影
  const start = b - 6; // 落地前 6f 逐词升起
  return (
    <div style={{ position: 'absolute', inset: 0, fontFamily: FONT, color: C.white, opacity: show }}>
      <div style={{ position: 'absolute', left: 90, right: 90, top: 1130 }}>
        <div style={{ opacity: seg(t, start, start + 12), marginBottom: 34 }}>
          <Img src={staticFile('logo.png')} style={{ height: 78 }} />
        </div>
        <Words
          text="ÚLTIMO DIA."
          t={t}
          start={start + 4}
          color={(i) => (i === 1 ? C.lime : C.white)}
          style={{ fontSize: 168, fontWeight: 900, lineHeight: 0.95, letterSpacing: -4 }}
        />
        <Words text="Black Winnek termina hoje, às 23h59." t={t} start={start + 12} style={{ fontSize: 44, fontWeight: 500, color: C.dim, marginTop: 26 }} />
        <div
          style={{
            marginTop: 54, display: 'inline-block', padding: '26px 46px', borderRadius: 999, background: C.lime, color: C.bg,
            fontSize: 42, fontWeight: 900, letterSpacing: 0.5,
            transform: `translateY(${(1 - seg(t, start + 20, start + 34, outCubic)) * 40}px)`,
            opacity: seg(t, start + 20, start + 32),
          }}
        >
          Acesse o site da Winnek →
        </div>
      </div>
    </div>
  );
};

// ── 一个完整画面（用于运动模糊的时间采样）──
const Scene: React.FC<{ t: number }> = ({ t }) => {
  const cam = cameraAt(t);
  const W = 1080, H = 1920;
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse 80% 60% at 50% 42%, #1c1f19 0%, ${C.bg} 70%)`,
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
        {CARDS.map((_, i) => {
          const p = POSES[i];
          const dist = Math.min(1, Math.abs(cam.af - i));
          const focus = 1 - dist;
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
              <Card i={i} t={t} af={cam.af} />
            </div>
          );
        })}
        {t > (FLIGHTS[3][0] + FLIGHTS[3][1]) / 2 && (() => {
          const p = POSES[4];
          return (
            <div
              style={{
                position: 'absolute', left: -W / 2, top: -H / 2, width: W, height: H,
                transform: `translate3d(${p.x}px,${p.y}px,${p.z}px) scale(${p.s})`,
              }}
            >
              <OverviewPlate t={t} />
            </div>
          );
        })()}
      </div>
    </AbsoluteFill>
  );
};

// 屏幕位移估计（px），用来自适应子帧数
const camShift = (t0: number, t1: number) => {
  const a = cameraAt(t0), b = cameraAt(t1);
  const d = Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * 0.5) / Math.min(a.s, b.s);
  const r = (Math.abs(a.rz - b.rz) + Math.abs(a.ry - b.ry) + Math.abs(a.rx - b.rx)) * 12;
  const s = Math.abs(a.s - b.s) * 900;
  return d + r + s;
};

export const BlackWinnek3D: React.FC = () => {
  const frame = useCurrentFrame();
  const SHUTTER = 0.5;
  const inFlight = FLIGHTS.some(([a, b]) => frame > a && frame < b + 1);
  const n = inFlight ? Math.max(1, Math.min(8, Math.ceil(camShift(frame - SHUTTER, frame) / 6))) : 1;
  if (n === 1) return <Scene t={frame} />;
  // 时间采样运动模糊：第 k 层不透明度 1/(k+1) 叠出等权平均
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      {Array.from({ length: n }, (_, k) => (
        <AbsoluteFill key={k} style={{ opacity: 1 / (k + 1) }}>
          <Scene t={frame - (SHUTTER * k) / Math.max(1, n - 1)} />
        </AbsoluteFill>
      ))}
    </AbsoluteFill>
  );
};
