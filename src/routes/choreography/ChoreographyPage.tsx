import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Icon } from '~/components/icons/Icon';
import { fileStamp } from '~/hooks/download';
import { useFleet } from '~/hooks/useFleet';
import { useLatestRef } from '~/hooks/useLatestRef';
import { SAVE_FAILED } from '~/hooks/usePersistedState';
import { useToast } from '~/hooks/useToast';
import { useToday } from '~/hooks/useToday';
import { FORMATIONS } from '~/lib/formations';
import type { EditableFormation, FormationId } from '~/types/formations';
import { FormationList } from './components/FormationList';
import { Glyph } from './components/Glyph';
import { Inspector } from './components/Inspector';
import { Menu, type MenuItem } from './components/Menu';
import { PresetModal } from './components/PresetModal';
import { Preview } from './components/Preview';
import { Timeline } from './components/Timeline';
import { Transport } from './components/Transport';
import { WaveformBar } from './components/WaveformBar';
import { draft } from './draft';
import { downloadJson, flightPathFile, showFile } from './exporters';
import { fmtClock } from './format';
import { useAudio } from './hooks/useAudio';
import { useMediaQuery } from './hooks/useMediaQuery';
import { usePlayback } from './hooks/usePlayback';
import { useShortcuts } from './hooks/useShortcuts';
import { useUnloadGuard } from './hooks/useUnloadGuard';
import { MAX_FORMATIONS } from './limits';
import { indexAt, momentAt, transitionSeconds } from './motion';
import {
  browserStorage,
  defaultProgramme,
  loadPresets,
  loadProgramme,
  programmeText,
  readProgramme,
  savePresets,
  saveProgramme,
  type Preset,
} from './programme';
import {
  makeEditable,
  makeUid,
  reducer,
  startTimes,
  totalDuration,
  type ChoreographyState,
  type Programme,
} from './store';
import './choreography.css';

/** 演目の頭へ移るときに足す時間（秒）。境目ちょうどだと、前の演目の終わりと区別できない */
const JUST_INSIDE_S = 0.01;
/** 「前の演目」で、いまの演目の頭へ戻るか、1 つ前へ移るかの境目（秒） */
const REWIND_S = 2;
/** 同じつまみの続けての変更を、1 回の「元に戻す」にまとめる間隔（ミリ秒） */
const SAME_EDIT_MS = 800;
/** タイムラインの倍率。1 で全体が収まる */
const ZOOMS = [1, 2, 3, 5, 8] as const;

/** 開いたときの中身。別のページから戻ったときは、編集の途中から続ける */
function openEditor() {
  const { programme, status } = loadProgramme(browserStorage());
  const state: ChoreographyState = draft.current ?? { ...programme, past: [], future: [] };
  return {
    state,
    savedText: programmeText(programme),
    saved: status === 'loaded',
    // 続きから始めるときは、保存を読めなかったことを知らせ直さない（既定の演目に戻してもいない）
    broken: status === 'broken' && draft.current === null,
  };
}

export function ChoreographyPage() {
  const [opened] = useState(openEditor);
  const [state, dispatch] = useReducer(reducer, opened.state);
  const { formations, bpm } = state;
  const starts = useMemo(() => startTimes(formations), [formations]);
  const totalDur = useMemo(() => totalDuration(formations), [formations]);
  const { show: showToast } = useToast();
  const { flyable } = useFleet(useToday()).stats;

  // 保存した内容との違い
  const [savedText, setSavedText] = useState(opened.savedText);
  const [everSaved, setEverSaved] = useState(opened.saved);
  const text = useMemo(() => programmeText({ formations, bpm }), [formations, bpm]);
  const unsaved = text !== savedText;
  useUnloadGuard(unsaved);

  const sound = useAudio();
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const player = usePlayback(totalDur, sound, !reducedMotion);
  const { clockRef, playing, time, seek, setPlaying } = player;

  // 選んでいる演目（設定の対象）と、再生位置の演目は別に持つ。再生が進んでも、設定の対象は入れ替わらない
  const [selected, setSelected] = useState(0);
  const selIdx = Math.min(selected, formations.length - 1);
  const sel = formations[selIdx]!;
  const moment = momentAt(formations, starts, time);
  const now = formations[moment.index]!;

  const latest = useLatestRef({ formations, starts, selIdx, state });
  useEffect(() => {
    draft.current = state;
  }, [state]);
  useEffect(() => {
    if (opened.broken) showToast('保存した振付を読めなかったので、既定の 9 演目で始めます');
  }, [opened, showToast]);

  const jumpTo = useCallback(
    (i: number) => {
      setSelected(i);
      seek(latest.current.starts[i]! + JUST_INSIDE_S);
    },
    [seek, latest]
  );

  // 変更を「元に戻す」に積むか。同じ項目を続けて動かしている間は、動かし始めの 1 回だけ積む
  const lastEdit = useRef({ key: '', at: 0 });
  const startsEdit = useCallback((key: string) => {
    const at = performance.now();
    const same = lastEdit.current.key === key && at - lastEdit.current.at < SAME_EDIT_MS;
    lastEdit.current = { key, at };
    return !same;
  }, []);

  const onPatch = useCallback(
    (patch: Partial<EditableFormation>) => {
      const { selIdx: i, formations: list, starts: from } = latest.current;
      const record = startsEdit(`${list[i]!._uid}:${Object.keys(patch).join()}`);
      dispatch({ type: 'patch', index: i, patch, record });
      // 別の演目が映っていたら、変えている演目を映す
      if (indexAt(from, clockRef.current.time) !== i) seek(from[i]! + JUST_INSIDE_S);
    },
    [latest, startsEdit, seek, clockRef]
  );
  const onSetDur = useCallback(
    (i: number, dur: number, begin: boolean) => {
      const key = `${latest.current.formations[i]!._uid}:dur`;
      dispatch({ type: 'setDur', index: i, dur, record: begin && startsEdit(key) });
    },
    [latest, startsEdit]
  );

  const [focusTick, setFocusTick] = useState(0);
  const roomLeft = useCallback(() => {
    if (latest.current.formations.length < MAX_FORMATIONS) return true;
    showToast(`演目は ${String(MAX_FORMATIONS)} 件までです`);
    return false;
  }, [latest, showToast]);
  const onAdd = useCallback(
    (typeId: FormationId) => {
      const base = FORMATIONS.find((f) => f.id === typeId);
      if (!base || !roomLeft()) return;
      const { selIdx: i, formations: list, starts: from } = latest.current;
      const formation = makeEditable(base, makeUid('new'));
      dispatch({ type: 'insertAfter', index: i, formation });
      setSelected(i + 1);
      seek(from[i]! + list[i]!.dur + JUST_INSIDE_S);
      setFocusTick((n) => n + 1);
      showToast(`「${base.jp}」を追加しました`);
    },
    [latest, roomLeft, seek, showToast]
  );
  const onDuplicate = useCallback(() => {
    if (!roomLeft()) return;
    const { selIdx: i, formations: list, starts: from } = latest.current;
    dispatch({ type: 'duplicate', index: i, uid: makeUid('dup') });
    setSelected(i + 1);
    seek(from[i]! + list[i]!.dur + JUST_INSIDE_S);
    showToast(`「${list[i]!.jp}」を複製しました`);
  }, [latest, roomLeft, seek, showToast]);
  const onDelete = useCallback(() => {
    const { selIdx: i, formations: list, starts: from } = latest.current;
    if (list.length <= 1) return;
    dispatch({ type: 'delete', index: i });
    setSelected(Math.min(i, list.length - 2));
    // 消した演目の後ろが前へ詰まるので、最後を消したときだけ 1 つ前の頭へ移る
    seek(from[Math.min(i, list.length - 2)]! + JUST_INSIDE_S);
    showToast(`「${list[i]!.jp}」を削除しました`);
  }, [latest, seek, showToast]);
  const onMove = useCallback(
    (dir: -1 | 1) => {
      const { selIdx: i, formations: list, starts: from } = latest.current;
      const to = i + dir;
      if (to < 0 || to >= list.length) return;
      dispatch({ type: 'move', index: i, dir });
      setSelected(to);
      // 動かした演目の、新しい頭の時刻
      seek((dir < 0 ? from[to]! : from[i]! + list[to]!.dur) + JUST_INSIDE_S);
    },
    [latest, seek]
  );

  const onBpm = useCallback(
    (v: number) => dispatch({ type: 'setBpm', bpm: v, record: startsEdit('bpm') }),
    [startsEdit]
  );

  const undo = () => {
    if (state.past.length === 0) return;
    lastEdit.current.key = '';
    dispatch({ type: 'undo' });
    showToast('元に戻しました');
  };
  const redo = () => {
    if (state.future.length === 0) return;
    lastEdit.current.key = '';
    dispatch({ type: 'redo' });
    showToast('やり直しました');
  };

  /** 中身を入れ替える。直前の並びへは「元に戻す」で戻れる */
  const replaceWith = useCallback(
    (p: Programme) => {
      lastEdit.current.key = '';
      dispatch({ type: 'replace', formations: p.formations, bpm: p.bpm });
      setSelected(0);
      seek(0);
    },
    [seek]
  );

  const save = () => {
    if (!saveProgramme(browserStorage(), { formations, bpm })) {
      showToast(SAVE_FAILED);
      return;
    }
    setSavedText(text);
    setEverSaved(true);
    showToast('このブラウザに保存しました。観賞ページの 9 演目は変わりません');
  };

  // プリセット
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [presets, setPresets] = useState(() => loadPresets(browserStorage()));
  const closePresets = useCallback(() => setPresetsOpen(false), []);
  const storePresets = (next: Record<string, Preset>, done: string) => {
    if (!savePresets(browserStorage(), next)) {
      showToast(SAVE_FAILED);
      return;
    }
    setPresets(next);
    showToast(done);
  };
  // 書く直前に読み直す。開いた後にほかのタブで保存した分を、消してしまわないように
  const onPresetSave = (name: string) =>
    storePresets(
      { ...loadPresets(browserStorage()), [name]: { savedAt: Date.now(), formations, bpm } },
      `プリセット「${name}」を保存しました`
    );
  const onPresetDelete = (name: string) => {
    const { [name]: _gone, ...rest } = loadPresets(browserStorage());
    storePresets(rest, `プリセット「${name}」を削除しました`);
  };
  const onPresetLoad = (name: string) => {
    const preset = presets[name];
    const res = readProgramme({ formations: preset?.formations, meta: { bpm: preset?.bpm } }, bpm);
    if (!res.ok) {
      showToast(`「${name}」を読めません：${res.error}`);
      return;
    }
    replaceWith(res.programme);
    setPresetsOpen(false);
    showToast(`「${name}」を読み込みました`);
  };

  // ファイル
  const fileRef = useRef<HTMLInputElement>(null);
  const onShowFile = async (file: File) => {
    let data: unknown;
    try {
      data = JSON.parse(await file.text());
    } catch {
      showToast('JSON として読めないファイルです');
      return;
    }
    const res = readProgramme(data, latest.current.state.bpm);
    if (!res.ok) {
      showToast(`演目を読めません：${res.error}`);
      return;
    }
    replaceWith(res.programme);
    const count = `${String(res.programme.formations.length)} 演目を読み込みました`;
    const song =
      res.audioName && !sound.audio ? [`曲は「${res.audioName}」を別に選んでください`] : [];
    showToast([count, ...res.notes, ...song].join('。'));
  };
  const audioInfo = sound.audio && { name: sound.audio.name, duration: sound.audio.duration };
  const onExport = () => {
    const at = new Date();
    downloadJson(
      `astra-flock-show-${fileStamp(at)}.json`,
      showFile({ formations, bpm }, audioInfo, flyable, at),
      2
    );
    showToast('演目をファイルに書き出しました');
  };
  const onExportPaths = () => {
    const at = new Date();
    const data = flightPathFile({ formations, bpm }, audioInfo, flyable, at);
    const bytes = downloadJson(`astra-flock-flightpath-${fileStamp(at)}.json`, data);
    showToast(
      `${String(data.drones.length)} 機の経路を書き出しました（${(bytes / 1e6).toFixed(1)} MB）`
    );
  };
  const onDefault = () => {
    replaceWith(defaultProgramme());
    showToast('既定の 9 演目に戻しました。「元に戻す」で取り消せます');
  };

  const onAudioFile = async (file: File) => {
    const result = await sound.load(file);
    if (result === 'stale') return;
    if (result === 'unsupported') showToast('このブラウザでは音源を鳴らせません');
    else if (result === 'unreadable') {
      showToast('音源を読めませんでした。別の形式（MP3 や WAV）で試してください');
    } else {
      setPlaying(false);
      showToast(`「${result.name}」を読み込みました。このページを閉じると外れます`);
    }
  };

  const showTransition = useCallback(() => {
    const { formations: list, starts: from, selIdx: i } = latest.current;
    const f = list[i]!;
    seek(Math.max(from[i]!, from[i]! + f.dur - transitionSeconds(f) - 1));
    setPlaying(true);
  }, [latest, seek, setPlaying]);

  const playAll = () => {
    seek(0);
    setPlaying(true);
  };
  const goPrev = () => {
    const { index, local } = moment;
    jumpTo(local > REWIND_S || index === 0 ? index : index - 1);
  };
  const goNext = () => jumpTo((moment.index + 1) % formations.length);

  useShortcuts({ undo, redo, save, togglePlay: player.toggle });

  // 画面の幅で変わる所
  const narrow = useMediaQuery('(max-width: 639px)');
  const [tab, setTab] = useState<'list' | 'settings'>('list');
  const [zoomAt, setZoomAt] = useState<number | null>(null);
  const zoomStep = zoomAt ?? (narrow ? 2 : 0);
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';

  const files: readonly MenuItem[] = [
    {
      id: 'presets',
      content: menuRow(<Glyph name="shelf" />, 'プリセット…'),
      onSelect: () => {
        setPresets(loadPresets(browserStorage())); // ほかのタブで保存した分も出す
        setPresetsOpen(true);
      },
    },
    {
      id: 'import',
      content: menuRow(<Glyph name="upload" />, '演目を読み込む'),
      onSelect: () => fileRef.current?.click(),
      separated: true,
    },
    {
      id: 'export',
      content: menuRow(<Icon name="download" />, '演目を書き出す'),
      onSelect: onExport,
    },
    {
      id: 'paths',
      content: menuRow(<Icon name="route" />, '機体ごとの経路を書き出す'),
      onSelect: onExportPaths,
    },
    {
      id: 'default',
      content: menuRow(<Icon name="repeat" />, '既定の 9 演目に戻す'),
      onSelect: onDefault,
      separated: true,
    },
  ];

  const list = (
    <FormationList
      formations={formations}
      selectedIndex={selIdx}
      nowIndex={moment.index}
      focusTick={focusTick}
      onSelect={jumpTo}
      onMove={onMove}
      onAdd={onAdd}
      onDuplicate={onDuplicate}
      onDelete={onDelete}
    />
  );
  const settings = (
    <Inspector
      formation={sel}
      next={formations[(selIdx + 1) % formations.length]!}
      index={selIdx}
      flyable={flyable}
      onPatch={onPatch}
      onShowTransition={showTransition}
    />
  );
  const onTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]'));
    const toList = e.key === 'Home' || (e.key !== 'End' && tab === 'settings');
    setTab(toList ? 'list' : 'settings');
    tabs[toList ? 0 : 1]?.focus();
  };

  return (
    <main className="ch-main" aria-label="振付エディタ">
      <header className="ch-head">
        <h1>振付エディタ</h1>
        <p className="ch-sum">
          <span>
            {formations.length} 演目・{fmtClock(totalDur)}
          </span>
          {(unsaved || everSaved) && (
            <span className={unsaved ? 'ch-state unsaved' : 'ch-state'}>
              <Icon name={unsaved ? 'dot' : 'check'} size={14} />
              {unsaved ? '未保存' : '保存済み'}
            </span>
          )}
        </p>
        <button
          type="button"
          className="ui-icon-btn"
          onClick={undo}
          aria-disabled={state.past.length === 0}
          aria-label="元に戻す"
          title={`元に戻す（${mod}Z）`}
        >
          <Glyph name="undo" />
        </button>
        <button
          type="button"
          className="ui-icon-btn"
          onClick={redo}
          aria-disabled={state.future.length === 0}
          aria-label="やり直す"
          title={`やり直す（${mod === '⌘' ? '⇧⌘' : 'Ctrl+Shift+'}Z）`}
        >
          <Glyph name="redo" />
        </button>
        <Menu
          className="ch-files"
          button={
            <>
              <Glyph name="file" size={18} />
              <span>ファイル</span>
              <Icon name="down" size={16} />
            </>
          }
          buttonClass="ui-btn"
          buttonLabel="ファイル"
          menuLabel="ファイル"
          items={files}
        />
        <button
          type="button"
          className="ui-btn primary ch-save"
          onClick={save}
          aria-label="このブラウザに保存"
          title={`このブラウザに保存（${mod}S）`}
        >
          <span>
            <span className="wide">このブラウザに</span>保存
          </span>
        </button>
        <input
          type="file"
          accept="application/json,.json"
          ref={fileRef}
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void onShowFile(file);
          }}
        />
      </header>

      <div className="ch-body">
        <section className="ch-preview" aria-label="プレビュー" data-theme="dark">
          <Preview
            formations={formations}
            starts={starts}
            clockRef={clockRef}
            playing={playing}
            still={reducedMotion}
          />
          <div className="ch-now">
            <b>
              <i>{moment.index + 1}</i>
              {now.jp}
              {moment.mix !== 0 && ` → ${formations[moment.next]!.jp}`}
            </b>
            <span>
              {fmtClock(moment.local)} / {fmtClock(now.dur)}
            </span>
          </div>
        </section>

        <section className="ch-timeline" aria-label="タイムライン">
          <Transport
            playing={playing}
            time={time}
            totalDur={totalDur}
            onPlayAll={playAll}
            onToggle={player.toggle}
            onPrev={goPrev}
            onNext={goNext}
            bpm={bpm}
            onBpm={onBpm}
            audio={sound.audio}
            onAudioFile={(file) => void onAudioFile(file)}
            onAudioClear={sound.clear}
            zoomIn={zoomStep < ZOOMS.length - 1 ? () => setZoomAt(zoomStep + 1) : null}
            zoomOut={zoomStep > 0 ? () => setZoomAt(zoomStep - 1) : null}
          />
          <Timeline
            formations={formations}
            starts={starts}
            totalDur={totalDur}
            selectedIndex={selIdx}
            time={time}
            bpm={bpm}
            zoom={ZOOMS[zoomStep]}
            onSelect={setSelected}
            onSeek={seek}
            onSetDur={onSetDur}
          >
            <WaveformBar audio={sound.audio} time={time} totalDur={totalDur} onSeek={seek} />
          </Timeline>
        </section>

        {narrow ? (
          <>
            <div
              className="ch-tabs"
              role="tablist"
              aria-label="編集する内容"
              tabIndex={-1}
              onKeyDown={onTabKeyDown}
            >
              {(['list', 'settings'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`ch-tab-${id}`}
                  aria-selected={tab === id}
                  aria-controls="ch-panel"
                  tabIndex={tab === id ? 0 : -1}
                  onClick={() => setTab(id)}
                >
                  {id === 'list' ? '演目' : `「${sel.jp}」の設定`}
                </button>
              ))}
            </div>
            <div
              className="ch-panel"
              id="ch-panel"
              role="tabpanel"
              aria-labelledby={`ch-tab-${tab}`}
            >
              {tab === 'list' ? list : settings}
            </div>
          </>
        ) : (
          <>
            {list}
            {settings}
          </>
        )}
      </div>

      <PresetModal
        open={presetsOpen}
        presets={presets}
        onClose={closePresets}
        onSave={onPresetSave}
        onLoad={onPresetLoad}
        onDelete={onPresetDelete}
      />
    </main>
  );
}

function menuRow(icon: React.ReactNode, label: string) {
  return (
    <>
      {icon}
      <span>{label}</span>
    </>
  );
}
