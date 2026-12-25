import { useCallback, useEffect, useState } from 'react';
import { useLatestRef } from '~/hooks/useLatestRef';
import { droneIdFromIndex, stepDroneIndex } from '~/lib/droneId';
import { DRONE_COUNT, FORMATIONS } from '~/lib/formations';
import { pickPovDrone } from '../pov';
import type { CameraMode } from '../types';
import type { ViewParams } from '../viewParams';

interface Options {
  /** URL で指定された機体と小窓。最初の 1 回だけ使う */
  urlView: ViewParams;
  camera: CameraMode;
  setCamera: (mode: CameraMode) => void;
  /** いまの演目の番号。乗る機体を、その形の外側から選ぶため */
  currentAct: () => number;
  /** いま出せる小窓の数（画面の幅と軽量モードで決まる） */
  maxPips: number;
  lite: boolean;
  notify: (message: string) => void;
}

export interface DroneViews {
  /** 乗っている機体。未選択は -1 */
  povIndex: number;
  /** 小窓で見たい機体（利用者が選んだ順）。実際に出せる数は画面と負荷で変わる */
  pips: readonly number[];
  /** 視点を変える。機体目線にするときは、乗る機体も決める */
  changeCamera: (mode: CameraMode) => void;
  /** 指定した機体に乗る */
  ride: (index: number) => void;
  /** ID 順に前後の機体へ */
  step: (dir: 1 | -1) => void;
  /** 編隊の外側にいる別の機体へ */
  other: () => void;
  addPip: (index: number) => void;
  removePip: (index: number) => void;
  /** 小窓の機体をメインにする。機体目線なら、メインだった機体と入れ替える */
  promotePip: (index: number) => void;
}

/** どの機体に乗り、どの機体を小窓で見るか */
export function useDroneViews({
  urlView,
  camera,
  setCamera,
  currentAct,
  maxPips,
  lite,
  notify,
}: Options): DroneViews {
  const [povIndex, setPovIndex] = useState(urlView.pov ?? -1);
  const [pips, setPips] = useState<readonly number[]>(() =>
    urlView.pips.filter((i) => i !== urlView.pov)
  );
  const latest = useLatestRef({ camera, povIndex, pips, maxPips, lite });

  const other = useCallback(() => {
    const targets = FORMATIONS[currentAct()]?.targets ?? FORMATIONS[0]!.targets;
    const next = pickPovDrone(targets, latest.current.povIndex);
    setPovIndex(next);
    setPips((list) => without(list, next));
    setCamera('drone');
  }, [currentAct, latest, setCamera]);

  const changeCamera = useCallback(
    (mode: CameraMode) => {
      if (mode === 'drone' && latest.current.povIndex < 0) other();
      else setCamera(mode);
    },
    [latest, other, setCamera]
  );

  const ride = useCallback(
    (index: number) => {
      setPovIndex(index);
      // 同じ映像が 2 つにならないよう、小窓からは外す
      setPips((list) => without(list, index));
      setCamera('drone');
    },
    [setCamera]
  );
  const step = useCallback(
    (dir: 1 | -1) => ride(stepDroneIndex(latest.current.povIndex, dir)),
    [ride, latest]
  );

  const addPip = useCallback(
    (index: number) => {
      const now = latest.current;
      const id = droneIdFromIndex(index);
      if (now.maxPips === 0) {
        notify(now.lite ? '軽量モードでは小窓を使えません' : '小窓を使えません');
      } else if (now.pips.includes(index)) {
        notify(`${id} はもう小窓にあります`);
      } else if (now.camera === 'drone' && index === now.povIndex) {
        notify(`${id} はメインの視点で表示しています`);
      } else if (now.pips.length >= now.maxPips) {
        notify(`小窓は ${String(now.maxPips)} つまでです。どれかを閉じてから追加してください`);
      } else {
        setPips([...now.pips, index]);
        notify(`${id} を小窓に追加しました`);
      }
    },
    [latest, notify]
  );
  const removePip = useCallback((index: number) => setPips((list) => without(list, index)), []);
  const promotePip = useCallback(
    (index: number) => {
      const main = latest.current.povIndex;
      if (latest.current.camera === 'drone' && main >= 0 && main !== index) {
        setPips((list) => list.map((i) => (i === index ? main : i)));
        setPovIndex(index);
      } else {
        ride(index);
      }
    },
    [latest, ride]
  );

  useEffect(() => {
    // 保存された設定が機体目線なら、開いたときに乗る機体を決める（URL で指定されていればそれに乗る）
    if (camera === 'drone' && urlView.pov === null) other();
    if (urlView.invalidPov !== null) {
      notify(
        `「${urlView.invalidPov}」に当たる機体がありません（AS-001〜${droneIdFromIndex(DRONE_COUNT - 1)}）`
      );
    }
    // 開いたときに 1 回だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { povIndex, pips, changeCamera, ride, step, other, addPip, removePip, promotePip };
}

/** index を除いた並び。含まれていなければ同じ配列を返し、余計な再描画を起こさない */
function without(list: readonly number[], index: number): readonly number[] {
  return list.includes(index) ? list.filter((i) => i !== index) : list;
}
