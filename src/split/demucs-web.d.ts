declare module "demucs-web" {
  interface Pair { left: Float32Array; right: Float32Array }
  interface Spec { leftReal: Float32Array; leftImag: Float32Array; rightReal: Float32Array; rightImag: Float32Array }
  export function prepareModelInput(left: Float32Array, right: Float32Array): { waveform: Float32Array; magSpec: Float32Array };
  export function standaloneMask(freq: Float32Array): Spec[];
  export function standaloneIspec(spec: Spec, length: number): Pair;
}
