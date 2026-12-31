import { encode } from "uqr";
import { qrPath } from "./two-factor";

/** Een QR-code als SVG-pad: `size` vakjes in het vierkant, met een witte rand van 2 vakjes. */
export function qrCode(text: string): { size: number; path: string } {
  const result = encode(text, { ecc: "M", border: 2 });
  return { size: result.size, path: qrPath(result.data) };
}
