import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { initialFormations } from '../store';
import { PresetModal } from './PresetModal';

function renderModal() {
  const props = {
    open: true,
    presets: { 秋の公演: { savedAt: 1, formations: initialFormations() } },
    onClose: vi.fn(),
    onSave: vi.fn(),
    onLoad: vi.fn(),
    onDelete: vi.fn(),
  };
  render(<PresetModal {...props} />);
  return props;
}
const nameField = () => screen.getByRole('textbox', { name: /名前を付けて保存/ });

describe('<PresetModal>', () => {
  it('開くと名前の欄へフォーカスする', () => {
    renderModal();
    expect(nameField()).toHaveFocus();
  });

  it('Enter だけでは保存しない。Ctrl か ⌘ を足したときと、ボタンで保存する', async () => {
    const { onSave } = renderModal();
    await userEvent.type(nameField(), ' 春 {Enter}');
    expect(onSave).not.toHaveBeenCalled();
    expect(nameField()).toHaveValue(' 春 ');
    fireEvent.keyDown(nameField(), { key: 'Enter', ctrlKey: true });
    expect(onSave).toHaveBeenLastCalledWith('春');
    await userEvent.type(nameField(), '夏');
    await userEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(onSave).toHaveBeenLastCalledWith('夏');
  });

  it('日本語の変換中は、Ctrl+Enter でも保存しない', async () => {
    const { onSave } = renderModal();
    await userEvent.type(nameField(), 'はる');
    fireEvent.keyDown(nameField(), { key: 'Enter', ctrlKey: true, isComposing: true });
    fireEvent.keyDown(nameField(), { key: 'Enter', ctrlKey: true, keyCode: 229 });
    expect(onSave).not.toHaveBeenCalled();
  });

  it('同じ名前があるときは、上書きになると分かる', async () => {
    renderModal();
    await userEvent.type(nameField(), '秋の公演');
    expect(screen.getByRole('button', { name: '上書き保存' })).toBeEnabled();
    expect(screen.getByText('同じ名前のプリセットを置き換えます')).toBeInTheDocument();
  });

  it('削除は 2 回押して初めて消す。別の所へ移ると取りやめる', async () => {
    const { onDelete } = renderModal();
    await userEvent.click(screen.getByRole('button', { name: '秋の公演 を削除' }));
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.blur(screen.getByRole('button', { name: '秋の公演 を本当に削除' }));
    const button = screen.getByRole('button', { name: '秋の公演 を削除' });
    await userEvent.click(button);
    fireEvent.click(button, { detail: 2 }); // ダブルクリックの 2 回目
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(button, { detail: 1 });
    expect(onDelete).toHaveBeenCalledWith('秋の公演');
    expect(nameField()).toHaveFocus();
  });

  it('読み込むボタンは、その名前を渡す', async () => {
    const { onLoad } = renderModal();
    await userEvent.click(screen.getByRole('button', { name: '読み込む' }));
    expect(onLoad).toHaveBeenCalledWith('秋の公演');
  });
});
