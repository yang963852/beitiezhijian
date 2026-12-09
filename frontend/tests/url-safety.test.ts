/** URL 安全判定（T47/T48/T49）：协议白名单与协议相对/反斜杠拒绝。 */

import { describe, expect, it } from "vitest";
import { isSafeImageUrl, isSafeSourceUrl } from "../src/lib/url-safety";

describe("isSafeImageUrl", () => {
  it("allows https and same-origin paths", () => {
    expect(isSafeImageUrl("https://example.org/scan.jpg")).toBe(true);
    expect(isSafeImageUrl("/media/scan.jpg")).toBe(true);
    expect(isSafeImageUrl("media/scan.jpg")).toBe(true);
  });

  it.each([
    "//evil.example/scan.jpg",
    "/\\evil.example/scan.jpg",
    "\\\\evil.example\\scan.jpg",
    "javascript:alert(1)",
    "data:image/svg+xml,<svg></svg>",
    "blob:https://example.org/abc",
    "http://example.org/scan.jpg",
    "https:foo.jpg",
    "https:/foo.jpg",
    "   ",
    "\u0000https://example.org/scan.jpg",
  ])("rejects unsafe value %s", (value) => {
    expect(isSafeImageUrl(value)).toBe(false);
  });
});

describe("isSafeSourceUrl", () => {
  it("allows http and https absolute URLs", () => {
    expect(isSafeSourceUrl("https://example.org/source")).toBe(true);
    expect(isSafeSourceUrl("http://example.org/source")).toBe(true);
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,<script></script>",
    "mailto:someone@example.org",
    "https:example.org/source",
    "/relative",
    "",
  ])("rejects unsafe source URL %s", (value) => {
    expect(isSafeSourceUrl(value)).toBe(false);
  });
});
