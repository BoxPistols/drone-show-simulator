import { describe, expect, it } from 'vitest';
import { MAX_FORMATIONS } from './limits';
import {
  defaultProgramme,
  loadPresets,
  loadProgramme,
  PRESETS_KEY,
  PROGRAMME_KEY,
  programmeText,
  readProgramme,
  savePresets,
  saveProgramme,
} from './programme';
import { initialFormations } from './store';

/** メモリ上の保存領域。初めの中身を渡せる */
function memory(seed: Record<string, string> = {}) {
  const data = new Map(Object.entries(seed));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}
const refusing = {
  getItem: () => {
    throw new Error('SecurityError');
  },
  setItem: () => {
    throw new Error('QuotaExceededError');
  },
};

function programmeOf(data: unknown) {
  const res = readProgramme(data);
  if (!res.ok) throw new Error(res.error);
  return res.programme;
}

describe('保存と読み戻し', () => {
  it('保存した内容がそのまま戻る', () => {
    const storage = memory();
    const formations = initialFormations().slice(2, 5);
    formations[0] = {
      ...formations[0]!,
      dur: 37.5,
      drones: 320,
      altitude: 88,
      spread: 72,
      speed: 0.7,
      easing: 'Elastic',
      paletteOverride: 'ember',
    };
    expect(saveProgramme(storage, { formations, bpm: 96 })).toBe(true);
    const { programme, status } = loadProgramme(storage);
    expect(status).toBe('loaded');
    expect(programmeText(programme)).toBe(programmeText({ formations, bpm: 96 }));
  });

  it('以前の形（演目の配列だけ）の保存も読む', () => {
    const old = initialFormations().slice(0, 4);
    const { programme, status } = loadProgramme(memory({ [PROGRAMME_KEY]: JSON.stringify(old) }));
    expect(status).toBe('loaded');
    expect(programme.formations.map((f) => f.typeId)).toEqual(['sphere', 'helix', 'torus', 'wave']);
    expect(programme.bpm).toBe(120);
  });

  it('保存が無ければ既定の 9 演目で始める', () => {
    const { programme, status } = loadProgramme(memory());
    expect(status).toBe('none');
    expect(programme.formations).toHaveLength(9);
  });

  it.each([
    ['JSON ではない', '{"formations": ['],
    ['別の物', '{"foo": 1}'],
    ['null', 'null'],
    ['空の並び', '[]'],
    ['id の無い演目', '[{"dur": 10}]'],
    ['演目が null', '[null]'],
  ])('壊れた保存（%s）は、既定の 9 演目に戻して知らせる', (_name, raw) => {
    const { programme, status } = loadProgramme(memory({ [PROGRAMME_KEY]: raw }));
    expect(status).toBe('broken');
    expect(programmeText(programme)).toBe(programmeText(defaultProgramme()));
  });

  it('保存領域を使えない設定でも落ちず、保存の失敗は false で返す', () => {
    expect(loadProgramme(refusing).status).toBe('none');
    expect(loadProgramme(null).status).toBe('none');
    expect(saveProgramme(refusing, defaultProgramme())).toBe(false);
    expect(saveProgramme(null, defaultProgramme())).toBe(false);
    expect(loadPresets(refusing)).toEqual({});
    expect(savePresets(refusing, {})).toBe(false);
  });
});

describe('readProgramme', () => {
  const one = (patch: Record<string, unknown>) =>
    programmeOf([{ ...initialFormations()[0], ...patch }]).formations[0]!;

  it('範囲の外の値を、つまみで選べる範囲に収める', () => {
    const f = one({ dur: 1, drones: 5000, altitude: -10, spread: 1, speed: 99 });
    expect(f).toMatchObject({ dur: 5, drones: 660, altitude: 30, spread: 20, speed: 2.5 });
  });

  it('つまみの上限（120 秒）より長い演目は、書いてある長さのまま読む', () => {
    expect(one({ dur: 187.5 }).dur).toBe(187.5);
    // 壊れた値だけは 1 時間で止める
    expect(one({ dur: 1e9 }).dur).toBe(3600);
  });

  it('BPM が書かれていなければ、渡した値を使う。書かれていれば、そちらを使う', () => {
    const formations = initialFormations().slice(0, 1);
    const bpmOf = (data: unknown, now?: number) => {
      const res = readProgramme(data, now);
      return res.ok ? res.programme.bpm : null;
    };
    expect(bpmOf(formations, 96)).toBe(96);
    expect(bpmOf({ formations, meta: {} }, 96)).toBe(96);
    expect(bpmOf({ formations, meta: { bpm: 140 } }, 96)).toBe(140);
    expect(bpmOf(formations)).toBe(120);
  });

  it('数でない値は初期値にする', () => {
    const f = one({ dur: 'x', drones: null, altitude: {}, spread: 'NaN', speed: undefined });
    expect(f).toMatchObject({ drones: 660, altitude: 60, spread: 55, speed: 1 });
    expect(f.dur).toBeGreaterThan(0);
  });

  it('知らない曲線・色は、画面が落ちない値に直す', () => {
    expect(one({ easing: 'Bounce' }).easing).toBe('Ease-both');
    expect(one({ paletteOverride: 'neon' }).paletteOverride).toBeNull();
    expect(one({ paletteOverride: 'formation' }).paletteOverride).toBeNull();
    expect(one({ paletteOverride: 'sakura' }).paletteOverride).toBe('sakura');
    expect(one({ color: 'url(x)' }).color).toBe('#6ed3e6');
  });

  it('知らない形は球体に置き換えて、件数を知らせる', () => {
    const res = readProgramme([{ id: 'dragon', jp: '竜' }, initialFormations()[1]]);
    expect(res.ok && res.programme.formations.map((f) => f.typeId)).toEqual(['sphere', 'helix']);
    expect(res.ok && res.notes.join()).toContain('1 件');
  });

  it('_uid は重ならないように付け直す', () => {
    const f = initialFormations()[0]!;
    const uids = programmeOf([f, f, f]).formations.map((x) => x._uid);
    expect(new Set(uids).size).toBe(3);
  });

  it('多すぎる演目は上限までで切り、知らせる', () => {
    const f = initialFormations()[0]!;
    const res = readProgramme(Array.from({ length: MAX_FORMATIONS + 5 }, () => f));
    expect(res.ok && res.programme.formations).toHaveLength(MAX_FORMATIONS);
    expect(res.ok && res.notes).toHaveLength(1);
  });
});

describe('プリセット', () => {
  it('演目の並びを持たない物を除いて読む', () => {
    const formations = initialFormations().slice(0, 2);
    const raw = JSON.stringify({
      秋: { savedAt: 5, formations, bpm: 90 },
      日時なし: { formations },
      空: { savedAt: 1, formations: [] },
      壊れた: 3,
      無: null,
    });
    const presets = loadPresets(memory({ [PRESETS_KEY]: raw }));
    expect(Object.keys(presets)).toEqual(['秋', '日時なし']);
    expect(presets['秋']).toMatchObject({ savedAt: 5, bpm: 90 });
    expect(presets['日時なし']).toMatchObject({ savedAt: 0 });
  });

  it('配列や壊れた文字列は空として扱う', () => {
    expect(loadPresets(memory({ [PRESETS_KEY]: '[1,2]' }))).toEqual({});
    expect(loadPresets(memory({ [PRESETS_KEY]: '{' }))).toEqual({});
  });
});
