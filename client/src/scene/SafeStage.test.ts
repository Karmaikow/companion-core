import { describe, expect, it } from 'vitest';
import { wasAway } from './SafeStage';

describe('perda da placa de vídeo', () => {
  it('com o navegador minimizado ou recém-aberto não conta como travamento (a qualidade fica)', () => {
    expect(wasAway(true, 100_000, 0)).toBe(true);
    expect(wasAway(false, 100_000, 97_000)).toBe(true);
  });
  it('no meio do jogo conta', () => expect(wasAway(false, 100_000, 20_000)).toBe(false));
});
