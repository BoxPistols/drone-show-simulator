import { afterEach, expect, it, vi } from 'vitest';
import { fileStamp, saveFile } from './download';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('ファイル名の日時は端末の時刻', () => {
  expect(fileStamp(new Date(2026, 0, 2, 3, 4, 5))).toBe('2026-01-02-03-04-05');
});

it('文字の中身に名前を付けて保存し、1 秒待ってから URL を手放す', async () => {
  vi.useFakeTimers();
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
  const saved: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    saved.push(`${this.download} ${this.href}`);
  });
  saveFile('一覧.csv', '機体,電池', 'text/csv');
  expect(saved).toEqual(['一覧.csv blob:test']);
  const file = create.mock.calls[0]![0] as Blob;
  expect(file.type).toBe('text/csv;charset=utf-8');
  expect(await file.text()).toBe('機体,電池');
  expect(revoke).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1000);
  expect(revoke).toHaveBeenCalledWith('blob:test');
});
