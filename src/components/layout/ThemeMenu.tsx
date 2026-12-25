import { Icon, type IconName } from '~/components/icons/Icon';
import type { ThemeChoice } from '~/hooks/theme';
import { useMenu } from '~/hooks/useMenu';
import { useTheme } from '~/hooks/useTheme';

const CHOICES: readonly { value: ThemeChoice; label: string; icon: IconName }[] = [
  { value: 'light', label: '明るい', icon: 'sun' },
  { value: 'dark', label: '暗い', icon: 'moon' },
  { value: 'system', label: '端末に合わせる', icon: 'display' },
];

/** 画面の明暗を選ぶ。ボタンの絵は、いま選んでいるものを示す */
export function ThemeMenu() {
  const { choice, setChoice } = useTheme();
  const { open, close, buttonProps, menuProps } = useMenu();
  const current = CHOICES.find((c) => c.value === choice) ?? CHOICES[2]!;

  return (
    <div className="theme-menu">
      <button
        {...buttonProps}
        type="button"
        className="ui-icon-btn"
        aria-label={`画面の明るさ：${current.label}`}
        title={`画面の明るさ：${current.label}`}
      >
        <Icon name={current.icon} />
      </button>
      {open && (
        <div {...menuProps} className="theme-menu-list" aria-label="画面の明るさ">
          {CHOICES.map((c) => (
            <button
              key={c.value}
              type="button"
              role="menuitemradio"
              aria-checked={c.value === choice}
              tabIndex={-1}
              onClick={() => {
                setChoice(c.value);
                close(true);
              }}
            >
              <Icon name={c.icon} />
              <span>{c.label}</span>
              {c.value === choice && <Icon name="check" size={18} className="theme-menu-check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
