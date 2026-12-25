import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AudioMeta } from '../hooks/useAudio';
import { Transport } from './Transport';

function renderTransport(audio: AudioMeta | null) {
  return render(
    <Transport
      playing={false}
      time={14}
      totalDur={368}
      onPlayAll={vi.fn()}
      onToggle={vi.fn()}
      onPrev={vi.fn()}
      onNext={vi.fn()}
      bpm={120}
      onBpm={vi.fn()}
      audio={audio}
      onAudioFile={vi.fn()}
      onAudioClear={vi.fn()}
      zoomIn={null}
      zoomOut={null}
    />
  );
}

describe('<Transport>', () => {
  it('読み込んだ音源の、名前と長さを出す', () => {
    const buffer = {} as AudioBuffer;
    renderTransport({ name: '港の灯.mp3', duration: 204.6, samples: [], buffer });
    expect(screen.getByRole('button', { name: /^港の灯\.mp3 ?・03:24$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '音源を外す' })).toBeInTheDocument();
  });

  it('音源が無ければ、長さも「外す」も出さない', () => {
    renderTransport(null);
    expect(screen.getByRole('button', { name: '音源を読み込む' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '音源を外す' })).not.toBeInTheDocument();
  });
});
