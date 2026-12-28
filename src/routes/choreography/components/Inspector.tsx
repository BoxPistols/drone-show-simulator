import { memo, useEffect, useState } from 'react';
import { PALETTES } from '~/lib/formations';
import {
  THEME_PALETTE_KEYS,
  type EditableFormation,
  type ThemePaletteKey,
} from '~/types/formations';
import { fmtSeconds } from '../format';
import { LIMITS, longestDur } from '../limits';
import { placementOf, slowestSpeed, topSpeed, transitionSeconds } from '../motion';
import { EasingCurves } from './EasingCurves';
import { Glyph } from './Glyph';
import { Slider } from './Slider';

interface Props {
  formation: EditableFormation;
  /** 移り変わりの先の演目。最後の演目では最初の演目 */
  next: EditableFormation;
  index: number;
  /** 飛ばせる機体の数（整備中を除く。運航ページと同じ数） */
  flyable: number;
  onPatch: (patch: Partial<EditableFormation>) => void;
  /** 終わりの、次の形へ移る所を再生する */
  onShowTransition: () => void;
}

/** 色の選択肢。null は「演目の色」 */
const COLOR_CHOICES: readonly (ThemePaletteKey | null)[] = [null, ...THEME_PALETTE_KEYS];

/** 長さのつまみ。ファイルから読んだ 120 秒より長い演目では、選んだときの長さまで伸ばし直せる */
function DurationSlider({ dur, onChange }: { dur: number; onChange: (dur: number) => void }) {
  const [first] = useState(dur);
  return (
    <Slider
      label="長さ"
      {...LIMITS.dur}
      max={longestDur(Math.max(first, dur))}
      value={dur}
      text={`${fmtSeconds(dur)} 秒`}
      onChange={onChange}
    />
  );
}

/**
 * 移り変わりで最も速い機体の速さ。どの機体がどこへ飛ぶかの計算が要るので、
 * ページの最初の表示を待たせないよう、画面に出したあとで求める
 */
function TopSpeed({ from, to }: { from: EditableFormation; to: EditableFormation }) {
  const [shown, setShown] = useState(false);
  useEffect(() => setShown(true), []);
  return <>最大 {shown ? Math.round(topSpeed(from, to)) : '…'} m/s</>;
}

/** 選んでいる演目の設定。つまみの下限は、機体どうしと海面に近づきすぎない所で止まる */
export const Inspector = memo(function Inspector({
  formation: f,
  next,
  index,
  flyable,
  onPatch,
  onShowTransition,
}: Props) {
  const place = placementOf(f);
  const spare = flyable - place.count;
  const slowest = slowestSpeed(f.dur);
  const speed = Math.max(slowest, f.speed);

  return (
    <section className="ch-inspector" aria-label="選んだ演目の設定">
      <h2>
        <span className="ci-num">{index + 1}</span>
        {f.jp}
      </h2>

      <DurationSlider key={f._uid} dur={f.dur} onChange={(dur) => onPatch({ dur })} />
      <Slider
        label="機数"
        {...LIMITS.drones}
        value={place.count}
        text={`${String(place.count)} 機`}
        note={
          <>
            飛ばせる {flyable}・
            {spare >= 0 ? `予備 ${String(spare)}` : <b>{String(-spare)} 機不足</b>}
          </>
        }
        noteTitle="整備中を除いた機体の数と、この演目で使わずに残る数"
        onChange={(drones) => onPatch({ drones })}
      />
      <Slider
        label="広がり"
        {...LIMITS.spread}
        min={place.minSpread}
        value={Math.max(place.minSpread, f.spread)}
        text={`幅 ${String(Math.round(place.width))} m`}
        onChange={(spread) => onPatch({ spread })}
      />
      <Slider
        label="高度"
        {...LIMITS.altitude}
        min={place.minAltitude}
        value={place.altitude}
        text={`${String(Math.round(place.altitude))} m（${String(Math.round(place.bottom))}〜${String(Math.round(place.top))} m）`}
        onChange={(altitude) => onPatch({ altitude })}
      />

      <div className="ci-head">
        <h3>「{next.jp}」への移り変わり</h3>
        <button
          type="button"
          className="ui-btn"
          onClick={onShowTransition}
          aria-label="移り変わりを見る"
          title="次の形へ移る所を再生する"
        >
          <Glyph name="play" size={16} />
          見る
        </button>
      </div>
      <EasingCurves selected={f.easing} onChange={(easing) => onPatch({ easing })} />
      <Slider
        label="移る速さ"
        {...LIMITS.speed}
        min={slowest}
        value={speed}
        text={`${speed.toFixed(1)} 倍・${transitionSeconds(f).toFixed(1)} 秒`}
        note={<TopSpeed from={f} to={next} />}
        noteTitle="いちばん長い距離を動く機体の、最も速い瞬間の速さ"
        onChange={(v) => onPatch({ speed: v })}
      />

      <div className="ci-head">
        <h3 id="ci-color">光の色</h3>
      </div>
      <div className="ch-choices colors" role="group" aria-labelledby="ci-color">
        {COLOR_CHOICES.map((key) => {
          const colors = key ? PALETTES[key].colors : [f.color];
          return (
            <button
              key={key ?? 'own'}
              type="button"
              aria-pressed={f.paletteOverride === key}
              onClick={() => onPatch({ paletteOverride: key })}
            >
              <span className="ci-swatch" aria-hidden="true">
                {colors.map((c, i) => (
                  <i key={i} style={{ background: c }} />
                ))}
              </span>
              <span>{key ? PALETTES[key].jp : '演目の色'}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
});
