declare module 'gifenc' {
  export function quantize(pixels: Uint8ClampedArray, colors: number): number[][]
  export function applyPalette(pixels: Uint8ClampedArray, palette: number[][]): Uint8Array
  export function GIFEncoder(): {
    writeFrame(
      data: Uint8Array,
      w: number,
      h: number,
      options: { palette: number[][]; delay: number },
    ): void
    finish(): void
    bytes(): Uint8Array<ArrayBuffer>
  }
}
