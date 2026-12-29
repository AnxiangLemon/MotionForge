import React from 'react';
import { Img, OffthreadVideo, staticFile, useCurrentFrame, Freeze } from 'remotion';
import type { Asset, Prepared } from '../src/plan';

export const clamp = (x: number) => Math.min(1, Math.max(x, 0));
const sCurve = (t: number) => t * t * (3 - 2 * t);
export const ease = (t: number, a: number, b: number) => sCurve(clamp((t - a) / (b - a)));
export const enter = (t: number) => 1 - Math.pow(1 - clamp(t), 4);
export const rect = (left: number, top: number, width: number, height: number): React.CSSProperties => ({
  position: 'absolute',
  left,
  top,
  width,
  height,
});
type Props = {
  s: Prepared;
  tall: boolean;
  action: boolean;
  depth: boolean;
  progress: number;
  accent: string;
  seconds: number;
  duration: number;
};
const paper: React.CSSProperties = {
  overflow: 'hidden',
  background: '#fffef7',
  borderRadius: 21,
  boxShadow: '0 3px 0 #fff9 inset,0 0 0 2px #fff7,0 7px 14px #05082229,0 26px 64px #02071757',
};
const fit = (a: Asset, w: number, h: number) => {
  const scale = Math.min(w / a.width, h / a.height);
  return { w: a.width * scale, h: a.height * scale };
};
function Picture({ a }: { a: Asset }) {
  return <Img src={staticFile(a.still)} style={{ width: '100%', display: 'block' }} />;
}

function Selection({ color, reveal }: { color: string; reveal: number }) {
  return (
    <div
      style={{
        ...rect(0, 0, 0, 0),
        width: reveal * 100 + '%',
        height: reveal * 100 + '%',
        boxShadow: 'inset 0 0 0 4px ' + color,
      }}
    >
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          style={{
            ...rect(-7, -7, 15, 15),
            left: i % 2 ? 'calc(100% - 8px)' : -7,
            top: i > 1 ? 'calc(100% - 8px)' : -7,
            border: '3px solid #fff',
            borderRadius: 4,
            background: color,
          }}
        />
      ))}
    </div>
  );
}

// A movable viewport and the corresponding revealed portion of the same, verified output.
function Document({ s, tall, action, progress: p, depth, accent, seconds }: Props) {
  const a = s.media,
    viewport = s.viewport!,
    ratio = viewport / a.height;
  const amount = action ? (ease(p, 0.17, 0.37) + ease(p, 0.47, 0.68)) / 2 : 0;
  const reveal = action ? ratio + amount * (1 - ratio) : 0.34 + 0.66 * enter(seconds / 1.15);
  const recede = action ? ease(p, 0.66, 0.82) : 0;
  const face = fit({ ...a, height: viewport }, tall ? 875 : 892, tall ? 693 : 750);
  const strip = fit(a, tall ? 419 : 417, tall ? 884 : 892);
  const left = tall ? 58 : 647;
  const x = tall ? 971 - strip.w : 1828 - strip.w;
  const y = tall ? 791 : 94;
  const tilt = depth && !action ? 1 - 0.8 * ease(seconds, 1.5, 2.8) : 0;
  const ring = action ? ease(p, 0, 0.06) * (1 - ease(p, 0.72, 0.8)) : 0;
  const dy = tall ? -60 * recede : 0;
  // Keep the full-width source unobstructed on phones. The three contact
  // prints are consecutive slices of the output, revealed as it grows.
  if (tall && action) {
    const preview = fit({ ...a, height: a.height / 3 }, 266, 334);
    return (
      <>
        <div style={{ ...rect(514 - face.w / 2, 836 - face.h / 2, face.w, face.h) }}>
          <div style={{ ...paper, width: '100%', height: '100%' }}>
            <div
              style={{
                transform: 'translateY(' + (-amount * (a.height - viewport) * face.w) / a.width + 'px)',
              }}
            >
              <Picture a={a} />
            </div>
          </div>
          <div style={{ position: 'absolute', inset: -11, opacity: ring }}>
            <Selection color={accent} reveal={enter(p / 0.17)} />
          </div>
        </div>
        <div
          style={{
            ...rect(78, 1232, 866, 50),
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 32,
            color: '#e6f1ff',
          }}
        >
          <span>{s.title}</span>
          <div style={{ width: 480, height: 4, background: '#ffffff40' }}>
            <div style={{ height: 4, width: reveal * 100 + '%', background: accent }} />
          </div>
          <span style={{ fontFamily: 'Bahnschrift,sans-serif', fontSize: 34, color: accent }}>
            {Math.round(reveal * 100)}%
          </span>
        </div>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            style={{ ...rect(78 + i * 300, 1322, 266, preview.h), background: '#ffffff0d', borderRadius: 10 }}
          >
            <div
              style={{
                ...paper,
                ...rect((266 - preview.w) / 2, 0, preview.w, preview.h * clamp(3 * reveal - i)),
                borderRadius: 10,
                opacity: clamp((3 * reveal - i) * 10),
              }}
            >
              <div style={{ transform: 'translateY(' + -i * preview.h + 'px)' }}>
                <Picture a={a} />
              </div>
            </div>
          </div>
        ))}
      </>
    );
  }
  return (
    <>
      <div
        style={{
          ...rect(
            left + ((tall ? 875 : 892) - face.w) / 2,
            (tall ? 916 : 531) - face.h / 2 + dy,
            face.w,
            face.h,
          ),
          transform:
            'perspective(2000px) rotateY(' +
            tilt * 7 +
            'deg) rotateZ(' +
            -tilt * 3 +
            'deg) scale(' +
            (1 - recede * 0.09) +
            ')',
        }}
      >
        <div
          style={{ ...paper, width: '100%', height: '100%', filter: 'brightness(' + (1 - 0.17 * recede) + ')' }}
        >
          <div
            style={{ transform: 'translateY(' + (-amount * (a.height - viewport) * face.w) / a.width + 'px)' }}
          >
            <Picture a={a} />
          </div>
        </div>
        <div style={{ position: 'absolute', inset: -11, opacity: ring }}>
          <Selection color={accent} reveal={enter(p / 0.175)} />
        </div>
      </div>
      <div
        style={{
          ...rect(x - (tall ? 120 : 40) * recede, y, strip.w, strip.h),
          transform:
            'perspective(1900px) rotateY(' +
            -tilt * 6 +
            'deg) rotateZ(' +
            tilt * 3.5 +
            'deg) scale(' +
            (1 + 0.035 * recede) +
            ')',
        }}
      >
        <div
          style={{
            ...paper,
            borderRadius: 14,
            width: '100%',
            height: reveal * 100 + '%',
            boxShadow: '0 0 0 2px #ffffff99,0 18px 40px #05152a55,0 40px 82px #01051c55',
          }}
        >
          <Picture a={a} />
        </div>
        {action && (
          <div
            style={{
              ...rect(-5, (reveal - ratio) * strip.h - 5, strip.w + 10, strip.h * ratio + 10),
              border: '5px solid ' + accent,
              borderRadius: 15,
              opacity: ring,
              boxShadow: '0 0 0 2px #0c566564',
            }}
          />
        )}
      </div>
    </>
  );
}

function Card({ s, tall, action, progress: p, depth, seconds, duration }: Props) {
  const frame = useCurrentFrame();
  const a = s.media,
    text = s.effect === 'extract',
    steps = s.effect === 'steps';
  const dims = fit(a, tall ? 898 : 1110, tall ? (text ? 666 : 890) : text ? 678 : 825);
  const cx = tall ? 517 : 1263;
  const cy = (tall ? 1090 : 546) - (text ? 100 : 0);
  const focus = action && text ? ease(p, 0.1, 0.33) : text ? 1 : 0;
  const tilt = depth && !action ? 1 - 0.85 * ease(seconds, 1.45, 2.9) : 0;
  const pop = action ? 1 - 0.03 * (1 - enter(seconds / 0.5)) : 1;
  const [rx, ry, rw, rh] = s.region ?? [0, 0, 1, 1];
  const scale = dims.w / a.width;
  const box = rect(rx * scale, ry * scale, rw * scale, rh * scale);
  const appear = text ? (action ? enter((p - 0.51) / 0.2) : 1) : 0;
  const play = Math.max(
    0,
    Math.min(a.frames - 1, Math.floor((frame * (a.frames - 1)) / Math.max(1, duration - 34))),
  );
  return (
    <>
      <div
        style={{
          ...rect(cx - dims.w / 2, cy - dims.h / 2, dims.w, dims.h),
          transform:
            'perspective(2300px) rotateY(' + -tilt * 6 + 'deg) rotateZ(' + tilt * 2 + 'deg) scale(' + pop + ')',
        }}
      >
        <div style={{ ...paper, position: 'absolute', inset: 0 }}>
          {action && a.frames > 1 ? (
            <Freeze frame={play}>
              <OffthreadVideo muted src={staticFile(a.src)} style={{ width: '100%', height: '100%' }} />
            </Freeze>
          ) : (
            <Picture a={a} />
          )}
          {steps &&
            s.overlays.map((layer, i) => (
              <div
                key={i}
                style={{
                  position: 'absolute',
                  inset: 0,
                  opacity: action
                    ? ease(p, 0.11 + (i * 0.59) / s.overlays.length, 0.16 + (i * 0.59) / s.overlays.length)
                    : 1,
                }}
              >
                <Picture a={layer} />
              </div>
            ))}
          {text && (
            <div
              style={{
                ...box,
                borderRadius: 6,
                boxShadow: '0 0 0 2000px rgba(5,16,35,' + 0.36 * focus + ')',
                opacity: focus,
              }}
            />
          )}
        </div>
        {text && (
          <div style={{ ...box, opacity: focus }}>
            <Selection color="#2589ff" reveal={action ? enter((p - 0.085) / 0.27) : 1} />
            {action && p > 0.31 && p < 0.53 && (
              <div
                style={{
                  position: 'absolute',
                  top: rh * scale * ease(p, 0.31, 0.53),
                  width: '100%',
                  height: 5,
                  background: '#3eb3fa',
                  boxShadow: '0 0 18px #3baaff',
                }}
              />
            )}
          </div>
        )}
      </div>
      {text && (
        <div
          style={{
            ...rect(
              cx - dims.w * 0.45,
              cy + dims.h / 2 + (tall ? 76 : 48) + 40 * (1 - appear),
              dims.w * 0.9,
              146,
            ),
            opacity: appear,
            background: '#f7faff',
            borderRadius: 21,
            boxShadow: '0 25px 50px #070c2655',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 32,
            color: '#182943',
          }}
        >
          <svg
            width="60"
            height="60"
            viewBox="0 0 48 48"
            fill="none"
            stroke="#17827f"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 14V7h30v7M24 7v32m-7 0h14" />
          </svg>
          <b style={{ fontSize: Math.min(54, (dims.w * 0.67) / Array.from(s.value!).length), fontWeight: 600 }}>
            {s.value}
          </b>
        </div>
      )}
    </>
  );
}

function Floating({ s, tall, action, progress: p }: Props) {
  const a = s.media,
    layer = s.overlays[0];
  const face = fit({ ...a, height: s.viewport ?? a.height }, tall ? 874 : 1020, tall ? 713 : 707);
  const card = fit(layer, tall ? 838 : 904, tall ? 402 : 376);
  const t = action ? ease(p, 0.14, 0.46) : 1,
    slide = action ? ease(p, 0.46, 0.72) : 1;
  const x = (tall ? 486 : 1208) - face.w / 2,
    y = (tall ? 975 : 490) - face.h / 2;
  return (
    <>
      <div style={{ ...paper, ...rect(x, y, face.w, face.h), filter: 'brightness(' + (1 - 0.22 * t) + ')' }}>
        <div style={{ transform: 'translateY(' + -slide * ((a.height * face.w) / a.width - face.h) + 'px)' }}>
          <Picture a={a} />
        </div>
      </div>
      <div
        style={{
          ...paper,
          ...rect(
            x + (face.w - card.w) / 2 + (tall ? 60 : 122) * t,
            y + face.h * 0.3 + (face.h * 0.7 - card.h * 0.54) * t,
            card.w,
            card.h,
          ),
          borderRadius: 4,
          opacity: action ? enter(p / 0.13) : 1,
          boxShadow: '0 16px 52px #01061f77',
        }}
      >
        <Picture a={layer} />
      </div>
    </>
  );
}
export function Artwork(props: Props) {
  if (props.s.effect === 'scroll') return <Document {...props} />;
  if (props.s.effect === 'float') return <Floating {...props} />;
  return <Card {...props} />;
}
