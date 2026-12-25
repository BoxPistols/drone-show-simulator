/** ファイル名に使う日時（2026-01-02-03-04-05）。端末の時刻 */
export function fileStamp(now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return [
    now.getFullYear(),
    two(now.getMonth() + 1),
    two(now.getDate()),
    two(now.getHours()),
    two(now.getMinutes()),
    two(now.getSeconds()),
  ].join('-');
}

/** 文字の中身をファイルとして保存する（端末の中だけで済み、どこにも送らない） */
export function saveFile(name: string, text: string, type = 'text/plain'): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  // 押した直後に消すと Safari が保存できないので、1 秒待つ
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
