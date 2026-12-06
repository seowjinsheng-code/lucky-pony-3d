export function hoofCycle(
  cycle: number,
  front?: boolean,
  bounce?: number,
  shape?: { duty?: number; stride?: number; lift?: number; ground?: number },
): { hip: number; knee: number; x: number; y: number; planted: boolean };
export function hindCycle(
  cycle: number,
  bounce?: number,
  shape?: { duty?: number; stride?: number; lift?: number; ground?: number },
): {
  hip: number;
  knee: number;
  hock: number;
  x: number;
  y: number;
  planted: boolean;
  stifleX: number;
  stifleY: number;
};
