import { isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { Button } from './Button';

/**
 * route の lazy な import() が失敗したとき（回線切れ、デプロイ直後に古いチャンクが消えたなど）の画面。
 * React Router の既定のエラー画面には復旧の導線がないので、再読み込みボタンを出す。
 */
export function RouteError() {
  const error = useRouteError();
  const detail = isRouteErrorResponse(error)
    ? `${String(error.status)} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : '';
  return (
    <div className="ui-notice" role="alert">
      <h1>ページを読み込めませんでした</h1>
      <p>接続を確認してから、再読み込みしてください。</p>
      {detail && <code>{detail}</code>}
      <Button variant="primary" onClick={() => window.location.reload()}>
        再読み込み
      </Button>
    </div>
  );
}
