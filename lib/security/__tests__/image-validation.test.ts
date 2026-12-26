import { describe, expect, it } from "vitest";
import {
  hasValidImageMagicBytes,
  parseAndValidateImageDataUrl,
} from "../image-validation";

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const VALID_JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);
const VALID_WEBP = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

describe("image binary magic-byte validation (M-4)", () => {
  it("accepts real PNG, JPEG, and WEBP binary signatures", () => {
    expect(hasValidImageMagicBytes(VALID_PNG, "image/png")).toBe(true);
    expect(hasValidImageMagicBytes(VALID_JPEG, "image/jpeg")).toBe(true);
    expect(hasValidImageMagicBytes(VALID_WEBP, "image/webp")).toBe(true);
  });

  it("rejects mismatched MIME types and spoofed SVG/HTML payloads", () => {
    expect(hasValidImageMagicBytes(VALID_PNG, "image/jpeg")).toBe(false);
    const svgPayload = Buffer.from("<svg onload=alert(1)></svg>", "utf8");
    expect(hasValidImageMagicBytes(svgPayload, "image/png")).toBe(false);

    const fakeDataUrl = `data:image/png;base64,${svgPayload.toString("base64")}`;
    expect(parseAndValidateImageDataUrl(fakeDataUrl)).toBeNull();
  });

  it("parses valid base64 image data URLs and enforces size cap", () => {
    const validDataUrl = `data:image/png;base64,${VALID_PNG.toString("base64")}`;
    const parsed = parseAndValidateImageDataUrl(validDataUrl);
    expect(parsed).not.toBeNull();
    expect(parsed?.mimeType).toBe("image/png");

    expect(parseAndValidateImageDataUrl(validDataUrl, 4)).toBeNull();
  });
});
