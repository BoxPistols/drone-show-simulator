import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { FORMATIONS } from '~/lib/formations';
import type { EditableFormation } from '~/types/formations';
import { makeEditable } from '../store';
import { Inspector } from './Inspector';

const sphere = makeEditable(FORMATIONS[0]!, 'a');
const helix = makeEditable(FORMATIONS[1]!, 'b');

/** つまみを動かすと演目が変わる、画面と同じつなぎ方 */
function Editor({ first, flyable = 650 }: { first: EditableFormation; flyable?: number }) {
  const [f, setF] = useState(first);
  return (
    <>
      <Inspector
        formation={f}
        next={helix}
        index={0}
        flyable={flyable}
        onPatch={(patch) => setF((prev) => ({ ...prev, ...patch }))}
        onShowTransition={() => {}}
      />
      <button type="button" onClick={() => setF(helix)}>
        別の演目
      </button>
    </>
  );
}

const slider = (name: string) => screen.getByRole('slider', { name });
const slide = (name: string, value: string) =>
  fireEvent.change(slider(name), { target: { value } });

describe('<Inspector> 長さ', () => {
  it('ふつうは 120 秒まで', () => {
    render(<Editor first={sphere} />);
    expect(slider('長さ')).toHaveAttribute('max', '120');
  });

  it('120 秒より長い演目は、縮めた後も、選んだときの長さまで戻せる', () => {
    render(<Editor first={{ ...sphere, dur: 187.5 }} />);
    expect(slider('長さ')).toHaveAttribute('max', '188');
    expect(slider('長さ')).toHaveAttribute('aria-valuetext', '187.5 秒');
    slide('長さ', '90');
    // 動かしている間に上限が縮むと、つまみが指から離れていく
    expect(slider('長さ')).toHaveAttribute('max', '188');
    fireEvent.click(screen.getByRole('button', { name: '別の演目' }));
    expect(slider('長さ')).toHaveAttribute('max', '120');
  });
});

describe('<Inspector> 機数', () => {
  it('使う数の隣に、飛ばせる数と、残る数か足りない数を出す', () => {
    render(<Editor first={{ ...sphere, drones: 480 }} />);
    expect(slider('機数')).toHaveAttribute('aria-valuetext', '480 機');
    expect(slider('機数')).toHaveAccessibleDescription('飛ばせる 650・予備 170');
    slide('機数', '650');
    expect(slider('機数')).toHaveAccessibleDescription('飛ばせる 650・予備 0');
    slide('機数', '660');
    expect(slider('機数')).toHaveAccessibleDescription(/^飛ばせる 650・ ?10 機不足$/);
  });
});
