import { describe, expect, it } from 'vitest';
import { missionCount, type MissionsView } from './missionsStore';

const view = { missions: [{ def: { slug: 'seiva-azul-1' }, progress: [2, 0] }] } as unknown as MissionsView;

describe('missionCount (objetivo marcado na coleta)', () => {
  it('conta o progresso da missão, não o que já havia na mochila', () => {
    expect(missionCount({ mission: { slug: 'seiva-azul-1', index: 0 } }, view)).toBe(2);
    expect(missionCount({ mission: { slug: 'seiva-azul-1', index: 1 } }, view)).toBe(0);
  });
  it('missão que não está na lista conta zero; objetivo comum não é de missão', () => {
    expect(missionCount({ mission: { slug: 'outra', index: 0 } }, view)).toBe(0);
    expect(missionCount({}, view)).toBeNull();
  });
});
