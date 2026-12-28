import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { FORMATIONS } from '~/lib/formations';
import { PALETTE_KEYS, SKY_KEYS } from '~/types/formations';
import { DEFAULT_PREFS } from '../types';
import { hudStore } from './testing';
import { TweaksPanel } from './TweaksPanel';

type Props = React.ComponentProps<typeof TweaksPanel>;

function panelProps(over: Partial<Props> = {}): Props {
  return {
    open: true,
    openerRef: { current: null },
    prefs: DEFAULT_PREFS,
    hud: hudStore({ fps: 58, dpr: 1.25 }),
    act: FORMATIONS[0]!,
    povIndex: -1,
    pips: [],
    maxPips: 4,
    pipNotice: null,
    autoHide: true,
    onClose: vi.fn(),
    onCameraChange: vi.fn(),
    onRide: vi.fn(),
    onOther: vi.fn(),
    onAddPip: vi.fn(),
    onRemovePip: vi.fn(),
    onPromotePip: vi.fn(),
    onPaletteChange: vi.fn(),
    onSkyChange: vi.fn(),
    onSizeChange: vi.fn(),
    onSpeedChange: vi.fn(),
    onToggle: vi.fn(),
    onVolumeChange: vi.fn(),
    onAutoHideToggle: vi.fn(),
    onSaveImage: vi.fn(),
    onHelp: vi.fn(),
    onHideHud: vi.fn(),
    ...over,
  };
}
function renderPanel(over: Partial<Props> = {}) {
  const props = panelProps(over);
  return { ...render(<TweaksPanel {...props} />), props };
}

describe('<TweaksPanel>', () => {
  it('groups the settings with the most used ones first', () => {
    renderPanel();
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      '視点',
      '光と空',
      '動き',
      '音',
      '小窓',
      '表示の状態',
    ]);
  });

  it('exposes the lite-mode switch with its explanation and reports toggles', async () => {
    const { props } = renderPanel();
    const lite = screen.getByRole('switch', { name: /軽量モード/ });
    expect(lite).toHaveAttribute('aria-checked', 'false');
    expect(lite).toHaveAccessibleDescription(/解像度を抑え/);
    await userEvent.click(lite);
    expect(props.onToggle).toHaveBeenCalledWith('lite');
  });

  it('reflects the effective prefs (auto lite shows as on)', () => {
    renderPanel({ prefs: { ...DEFAULT_PREFS, lite: true, trails: true } });
    expect(screen.getByRole('switch', { name: /軽量モード/ })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    expect(screen.getByRole('switch', { name: /残像/ })).toHaveAttribute('aria-checked', 'true');
  });

  it('in lite mode, says that trails and PiPs do not work instead of switching nothing', async () => {
    const { props } = renderPanel({ prefs: { ...DEFAULT_PREFS, lite: true }, maxPips: 0 });
    const trails = screen.getByRole('switch', { name: '光の残像' });
    expect(trails).toHaveAttribute('aria-disabled', 'true');
    expect(trails).toHaveAccessibleDescription('軽量モードでは出ません');
    await userEvent.click(trails);
    expect(props.onToggle).not.toHaveBeenCalled();
    const add = screen.getByRole('button', { name: '小窓に追加' });
    expect(add).toBeDisabled();
    expect(add).toHaveAccessibleDescription('軽量モードでは、小窓を追加できません');
  });

  it('線の表示を切り替えられ、その間は残像が効かないことを伝える', async () => {
    const { props } = renderPanel({ prefs: { ...DEFAULT_PREFS, wire: true } });
    const wire = screen.getByRole('switch', { name: '線の表示' });
    expect(wire).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(wire);
    expect(props.onToggle).toHaveBeenCalledWith('wire');
    expect(screen.getByRole('switch', { name: '光の残像' })).toHaveAccessibleDescription(
      '線の表示では出ません'
    );
  });

  it('is hidden from assistive tech when closed but stays in the DOM', () => {
    const { container } = renderPanel({ open: false });
    const panel = container.querySelector('#tweaks-panel');
    expect(panel).toHaveAttribute('aria-hidden', 'true');
    expect(panel).not.toHaveClass('open');
  });

  it('offers the three camera modes as a radio group and reports the choice', async () => {
    const { props } = renderPanel();
    const views = within(screen.getByRole('radiogroup', { name: '視点' }));
    expect(views.getAllByRole('radio')).toHaveLength(3);
    expect(views.getByRole('radio', { name: '観客席' })).toBeChecked();
    await userEvent.click(views.getByRole('radio', { name: '機体目線' }));
    expect(props.onCameraChange).toHaveBeenCalledWith('drone');
    await userEvent.click(views.getByRole('radio', { name: '一周' }));
    expect(props.onCameraChange).toHaveBeenCalledWith('fly');
  });

  it('in drone view shows which drone is used and lets you pick another', async () => {
    const { props, rerender } = renderPanel({
      prefs: { ...DEFAULT_PREFS, camera: 'drone' },
      povIndex: 41,
    });
    expect(screen.getByLabelText('機体を指定')).toHaveAttribute('placeholder', 'AS-042');
    await userEvent.click(screen.getByRole('button', { name: '別の機体へ' }));
    expect(props.onOther).toHaveBeenCalledTimes(1);
    rerender(<TweaksPanel {...props} prefs={DEFAULT_PREFS} />);
    expect(screen.queryByRole('button', { name: '別の機体へ' })).not.toBeInTheDocument();
  });

  it('names every light colour and sky, and reports the choice', async () => {
    const { props } = renderPanel();
    const colors = within(screen.getByRole('radiogroup', { name: '光の色' }));
    expect(colors.getAllByRole('radio')).toHaveLength(PALETTE_KEYS.length);
    await userEvent.click(colors.getByRole('radio', { name: '桜' }));
    expect(props.onPaletteChange).toHaveBeenCalledWith('sakura');
    const skies = within(screen.getByRole('radiogroup', { name: '空' }));
    expect(skies.getAllByRole('radio')).toHaveLength(SKY_KEYS.length);
    await userEvent.click(skies.getByRole('radio', { name: '黄昏' }));
    expect(props.onSkyChange).toHaveBeenCalledWith('twilight');
  });

  it('sets the playback speed', async () => {
    const { props } = renderPanel();
    const speeds = within(screen.getByRole('radiogroup', { name: '再生の速さ' }));
    expect(speeds.getByRole('radio', { name: '1×' })).toBeChecked();
    await userEvent.click(speeds.getByRole('radio', { name: '2×' }));
    expect(props.onSpeedChange).toHaveBeenCalledWith(2);
  });

  it('music switch and volume slider report changes', async () => {
    const { props } = renderPanel({ prefs: { ...DEFAULT_PREFS, volume: 0.25 } });
    await userEvent.click(screen.getByRole('switch', { name: 'アンビエント音楽' }));
    expect(props.onToggle).toHaveBeenCalledWith('music');
    const slider = screen.getByRole('slider', { name: '音量' });
    expect(slider).toHaveValue('0.25');
    expect(screen.getByText('25%')).toBeInTheDocument();
  });

  it('shows real numbers about the stage, and only while open', () => {
    const { rerender, props } = renderPanel();
    const heights = screen.getByText('「球体」の高さ').parentElement;
    expect(heights).toHaveTextContent(/\d+〜\d+ m/);
    expect(screen.getByText('毎秒 58 回')).toBeInTheDocument();
    expect(screen.getByText('1.25 倍')).toBeInTheDocument();
    rerender(<TweaksPanel {...props} open={false} />);
    expect(screen.queryByText('毎秒 58 回')).not.toBeInTheDocument();
  });

  it('moves focus to the heading when opened and back to the button when closed', async () => {
    function Page() {
      const openerRef = useRef<HTMLElement | null>(null);
      const [open, setOpen] = useState(false);
      const props = panelProps({ open, openerRef, onClose: () => setOpen(false) });
      return (
        <>
          <button
            type="button"
            onClick={(e) => {
              openerRef.current = e.currentTarget;
              setOpen(true);
            }}
          >
            開く
          </button>
          <TweaksPanel {...props} />
        </>
      );
    }
    render(<Page />);
    await userEvent.click(screen.getByRole('button', { name: '開く' }));
    expect(screen.getByRole('heading', { name: '演出設定' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: '設定を閉じる' }));
    expect(screen.getByRole('button', { name: '開く' })).toHaveFocus();
  });
});
