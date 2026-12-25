import type { ChoreographyState } from './store';

/**
 * 編集の途中の内容。別のページへ移っても残り、戻ってきたときに続きから始められる。
 * 保存ではないので、タブを閉じるか読み込み直すと消える。
 */
export const draft: { current: ChoreographyState | null } = { current: null };
