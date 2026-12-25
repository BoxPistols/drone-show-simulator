/**
 * 日本語入力の変換中に押されたキーか。
 * 変換を確定する Enter や、変換を取り消す Esc を、保存や閉じる操作と取り違えないために使う。
 * Safari は確定の Enter で isComposing が false になるので、keyCode 229 も見る。
 */
export function isImeKey(e: { isComposing?: boolean; keyCode?: number }): boolean {
  return e.isComposing === true || e.keyCode === 229;
}
