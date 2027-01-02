/**
 * Acabamento da imagem, igual nas três cenas (Refúgio, mundo e Áster): brilho, vinheta, tom e suavização de bordas.
 */
import { EffectComposer, Bloom, Vignette, ToneMapping, SMAA } from '@react-three/postprocessing';
import { SMAAPreset, ToneMappingMode } from 'postprocessing';

/** `bloom` = [intensidade, limiar] de dia; `touch` = aparelho de toque (suavização mais leve, ver docs/NITIDEZ.md). */
export function PostFx({ night, bloom = [0.55, 0.78], shade, touch }: { night: number; bloom?: [number, number]; shade: number; touch: boolean }) {
  return (
    <EffectComposer key={touch ? 't' : 'd'} multisampling={0} enableNormalPass={false}>
      <Bloom mipmapBlur intensity={bloom[0] + night * 0.45} luminanceThreshold={bloom[1] - night * 0.12} luminanceSmoothing={0.2} />
      <Vignette offset={0.3} darkness={shade} />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <SMAA preset={touch ? SMAAPreset.MEDIUM : SMAAPreset.ULTRA} />
    </EffectComposer>
  );
}
