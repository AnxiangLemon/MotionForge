import React from 'react';
import { AbsoluteFill, Composition, Img, Sequence, registerRoot, staticFile, useCurrentFrame } from 'remotion';
import { Artwork, ease, enter, rect } from './art';
import type { Cut, Film, ScreenProduct } from '../src/plan';
import { frameCount } from '../src/plan';

const font = '"Noto Sans SC","Microsoft YaHei","PingFang SC",sans-serif';
const chars = (s: string) => [...s].reduce((sum, ch) => sum + (ch.charCodeAt(0) < 128 ? 0.65 : 1), 0);
function Backdrop({ tall, color, flat }: { tall: boolean; color: string; flat: boolean }) {
  return (
    <AbsoluteFill
      style={{
        background: flat
          ? '#11182d'
          : 'radial-gradient(ellipse at 88% 28%, ' +
            color +
            '42, transparent 44%),radial-gradient(ellipse at 72% 86%,#4947a2 0%,transparent 55%),linear-gradient(130deg,#0b1125,#171b40 70%,#28224e)',
      }}
    >
      {!flat && (
        <svg
          width="100%"
          height="100%"
          preserveAspectRatio="xMidYMid slice"
          viewBox="0 0 1920 1080"
          style={{ transform: tall ? 'rotate(180deg)' : 'none' }}
        >
          <g strokeWidth="1.4" fill="none" stroke={color}>
            {Array.from({ length: 11 }, (_, i) => (
              <path
                key={i}
                opacity={0.23 - i * 0.016}
                transform={'translate(' + i * 27 + ' ' + i * 21 + ')'}
                d="M-70 1350 Q260 725 838 685 C1590 633 1147 148 1858 -112"
              />
            ))}
            {Array.from({ length: 6 }, (_, i) => (
              <path
                key={i}
                opacity={0.1 - i * 0.01}
                transform={'translate(' + i * -48 + ' ' + i * 10 + ')'}
                d="M118 -190 Q465 106 997 1 Q1525 -104 2040 267"
              />
            ))}
          </g>
        </svg>
      )}
    </AbsoluteFill>
  );
}
function Brand({ p, size }: { p: ScreenProduct; size: number }) {
  return (
    <div style={{ display: 'flex', gap: size * 0.26, alignItems: 'center', whiteSpace: 'nowrap' }}>
      {p.logo && <Img src={staticFile(p.logo)} style={{ width: size, height: size, objectFit: 'contain' }} />}
      <div
        style={{
          fontFamily: '"Segoe UI",' + font,
          fontSize: size * 0.8,
          letterSpacing: '-.04em',
          fontWeight: 700,
          lineHeight: 1.3,
        }}
      >
        {p.name}
      </div>
    </div>
  );
}

function Finale({ p }: { p: ScreenProduct }) {
  const t = useCurrentFrame() / 30,
    reveal = enter(t / 0.64);
  return (
    <>
      {p.scenes.map((s, i) => {
        const locations =
          p.scenes.length === 1
            ? [[735, 740, 0]]
            : p.scenes.length === 2
              ? [
                  [65, 75, -7],
                  [1401, 733, 6],
                ]
              : [
                  [65, 75, -7],
                  [1411, 139, 6],
                  [48, 753, 6],
                  [1401, 728, -7],
                ];
        const [x, y, rot] = locations[i];
        const layer = s.effect === 'float' ? s.media : (s.overlays.at(-1) ?? s.media);
        const h = s.effect === 'extract' ? 110 : Math.min(228, (450 * layer.height) / layer.width);
        const w =
          s.effect === 'showcase' || s.effect === 'steps'
            ? Math.min(450, (h * layer.width) / layer.height)
            : 450;
        return (
          <div
            key={s.id}
            style={{
              ...rect(x + (450 - w) / 2, y, w, h),
              borderRadius: 14,
              boxShadow: '0 22px 70px #03072070',
              overflow: 'hidden',
              transform:
                'translateY(' + (1 - reveal) * 80 + 'px) rotate(' + (p.style === 'flat' ? 0 : rot) + 'deg)',
              opacity: reveal * 0.8,
            }}
          >
            {s.effect === 'extract' ? (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: '#f8fbff',
                  color: '#152845',
                  textAlign: 'center',
                  lineHeight: '110px',
                  fontSize: Math.min(40, 398 / chars(s.value!)),
                  fontWeight: 600,
                }}
              >
                {s.value}
              </div>
            ) : (
              <Img
                src={staticFile(layer.still)}
                style={{ width: '100%', transform: s.effect === 'float' ? 'translateY(-38%)' : 'none' }}
              />
            )}
            {s.effect === 'float' && (
              <Img
                src={staticFile(s.overlays[0].still)}
                style={{
                  position: 'absolute',
                  width: '74%',
                  right: 9,
                  bottom: 9,
                  boxShadow: '0 6px 12px #001b3866',
                }}
              />
            )}
          </div>
        );
      })}
      <AbsoluteFill
        style={{
          justifyContent: 'center',
          alignItems: 'center',
          transform: 'scale(' + (0.94 + 0.06 * reveal) + ')',
        }}
      >
        <Brand p={p} size={Math.min(151, 960 / (chars(p.name) * 0.85 + 1.4))} />
        <div
          style={{
            fontSize: Math.min(48, 840 / chars(p.tagline)),
            color: p.accent,
            marginTop: 46,
            fontWeight: 600,
          }}
        >
          {p.tagline}
        </div>
        {p.version && <div style={{ marginTop: 34, color: '#d9def4', fontSize: 30 }}>{p.version}</div>}
      </AbsoluteFill>
    </>
  );
}
function Shot({ film, cut }: { film: Film; cut: Cut }) {
  const frame = useCurrentFrame(),
    seconds = film.cover ? 1.35 : frame / 30;
  const p = film.product,
    tall = film.layout === 'tall',
    flat = p.style === 'flat';
  const ix = p.scenes.findIndex((s) => s.id === cut.id),
    s = p.scenes[ix];
  const action = cut.role === 'action',
    outro = cut.role === 'outro';
  if (outro && !tall) return <Finale p={p} />;
  const hero = s.hero ?? s.headline;
  const headline = film.cover ? (s.cover ?? hero) : action ? s.headline : outro ? (s.cover ?? hero) : hero;
  const progress = frame / (cut.duration - 1);
  const w = tall ? 888 : 501,
    left = tall ? 74 : 111;
  const size = Math.floor(Math.min(tall ? 118 : 114, w / Math.max(...headline.map(chars))));
  const titleTop = tall ? 208 : 493 - size * 1.18;
  const detailTop = tall ? titleTop + size * 2.35 + 25 : titleTop + size * 2.35 + 45;
  const raise = flat ? 1 : enter(seconds / 0.6);
  const reveal = action ? enter(seconds / 0.4) : 1;
  const detailSize = Math.min(34, (w * 3.7) / chars(s.detail));
  const showDetail = action && !tall;
  return (
    <>
      <div style={{ ...rect(left, tall ? 92 : 104, w, 90) }}>
        <Brand p={p} size={Math.min(tall ? 65 : 71, w / (chars(p.name) * 0.85 + 1.4))} />
      </div>
      <div
        style={{
          ...rect(left, titleTop, w, 380),
          lineHeight: 1.16,
          fontWeight: 900,
          fontSize: size,
          letterSpacing: '-.045em',
        }}
      >
        {headline.map((str, i) => (
          <div
            key={i}
            style={{
              color: i ? p.accent : '#f8fbff',
              whiteSpace: 'nowrap',
              transform: 'translateY(' + ((1 - raise) * (18 + 18 * i) + (1 - reveal) * 20) + 'px)',
              opacity: 0.35 + 0.65 * reveal,
            }}
          >
            {str}
          </div>
        ))}
      </div>
      {showDetail && (
        <div
          style={{
            ...rect(left + 2, detailTop, w - 10, 202),
            fontSize: detailSize,
            lineHeight: 1.68,
            letterSpacing: '.012em',
            fontWeight: 500,
            color: '#d0dbef',
            opacity: enter((seconds - 0.12) / 0.55),
          }}
        >
          {s.detail}
        </div>
      )}
      {!action && !tall && (
        <div
          style={{
            ...rect(left + 4, detailTop, w, 72),
            color: '#d0dbef',
            fontSize: Math.min(36, w / chars(s.title)),
            letterSpacing: '.05em',
            fontWeight: 500,
          }}
        >
          {s.title}
        </div>
      )}
      <div style={{ position: 'absolute', inset: 0, transform: 'translateY(' + (1 - raise) * 24 + 'px)' }}>
        <Artwork
          s={s}
          tall={tall}
          action={action}
          depth={!flat}
          progress={progress}
          seconds={seconds}
          duration={cut.duration}
          accent={p.accent}
        />
      </div>
      {action && !tall && (
        <div
          style={{ ...rect(left, 916, 475, 70), display: 'flex', alignItems: 'center', gap: 25, fontSize: 29 }}
        >
          <span
            style={{
              color: p.accent,
              fontFamily: 'Bahnschrift, sans-serif',
              fontWeight: 600,
              letterSpacing: 2,
            }}
          >
            0{ix + 1}
          </span>
          <div style={{ display: 'flex', gap: 9 }}>
            {p.scenes.map((step, i) => (
              <div key={step.id} style={{ width: 55, height: 5, borderRadius: 8, background: '#dcefff40' }}>
                <div
                  style={{
                    width: (i === ix ? progress * 100 : i < ix ? 100 : 0) + '%',
                    height: 5,
                    borderRadius: 8,
                    background: p.accent,
                  }}
                />
              </div>
            ))}
          </div>
          <span
            style={{ fontSize: Math.min(29, 160 / chars(s.title)), color: '#e4ecfa', whiteSpace: 'nowrap' }}
          >
            {s.title}
          </span>
        </div>
      )}
      {tall && action && s.effect !== 'scroll' && (
        <div
          style={{
            ...rect(left, 1572, 876, 130),
            fontSize: Math.min(39, 1660 / chars(s.detail)),
            lineHeight: 1.44,
            color: '#e4ecfa',
          }}
        >
          {s.detail}
        </div>
      )}
      {tall && !action && (
        <div style={{ ...rect(left, 506, 828, 55), fontSize: 38, color: '#dfebfa', fontWeight: 500 }}>
          {s.title}
        </div>
      )}
      {!film.cover && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            background: '#10172c',
            opacity:
              frame < 8 && cut.start > 0
                ? 0.21 * (1 - ease(frame, 0, 8))
                : !outro
                  ? 0.25 * ease(frame, cut.duration - 7, cut.duration)
                  : 0,
          }}
        />
      )}
    </>
  );
}
function Movie(film: Film) {
  return (
    <AbsoluteFill style={{ fontFamily: font, color: '#f9fcff', overflow: 'hidden' }}>
      <Backdrop
        color={film.product.accent}
        flat={film.product.style === 'flat'}
        tall={film.layout === 'tall'}
      />
      {film.cuts.map((c) => (
        <Sequence key={c.start} from={c.start} durationInFrames={c.duration}>
          <Shot film={film} cut={c} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
}
function Root() {
  return (
    <Composition
      id="Product"
      component={Movie}
      fps={30}
      width={1920}
      height={1080}
      durationInFrames={900}
      defaultProps={{} as Film}
      calculateMetadata={({ props }) => ({
        width: props.layout === 'tall' ? 1080 : 1920,
        height: props.layout === 'tall' ? 1920 : 1080,
        durationInFrames: props.cover ? 1 : frameCount(props.cuts),
      })}
    />
  );
}
registerRoot(Root);
