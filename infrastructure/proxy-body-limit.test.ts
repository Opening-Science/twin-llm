import { describe, expect, test } from "bun:test";

import {
  declaresOverProxyLimit,
  PROXY_BODY_LIMIT,
  PROXY_BODY_LIMIT_BYTES,
  reachedProxyLimit,
} from "./proxy-body-limit";

describe("proxy body limit", () => {
  test("the byte count is the config string as Next reads it", () => {
    expect(PROXY_BODY_LIMIT).toBe("52mb");
    expect(PROXY_BODY_LIMIT_BYTES).toBe(54_525_952);
  });

  test("a declared length at or over the limit is refused; missing or bad is not", () => {
    expect(declaresOverProxyLimit(String(PROXY_BODY_LIMIT_BYTES))).toBe(true);
    expect(declaresOverProxyLimit(String(PROXY_BODY_LIMIT_BYTES - 1))).toBe(false);
    expect(declaresOverProxyLimit(null)).toBe(false);
    expect(declaresOverProxyLimit("not-a-number")).toBe(false);
  });

  test("a body that reached the limit may be cut", () => {
    expect(reachedProxyLimit(PROXY_BODY_LIMIT_BYTES)).toBe(true);
    expect(reachedProxyLimit(PROXY_BODY_LIMIT_BYTES - 1)).toBe(false);
  });
});
