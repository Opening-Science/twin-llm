import { describe, expect, test } from "bun:test";

import {
  checkLaunchToken,
  cookieValue,
  launchRefusalResponse,
  MIN_LAUNCH_TOKEN_LENGTH,
  readLaunchToken,
} from "./launch-token";

const KEY = "a".repeat(64);
const withCookie = (cookie?: string) =>
  new Request(
    "http://localhost:3000/",
    cookie === undefined ? {} : { headers: { cookie } },
  );

describe("the launch key from the env", () => {
  test("unset or empty is off", () => {
    expect(readLaunchToken(undefined)).toEqual({ kind: "off" });
    expect(readLaunchToken("")).toEqual({ kind: "off" });
  });

  test("long enough is on; shorter is a mistake that refuses everything", () => {
    expect(readLaunchToken(KEY)).toEqual({
      kind: "on",
      token: KEY,
    });
    const short = "a".repeat(MIN_LAUNCH_TOKEN_LENGTH - 1);
    expect(readLaunchToken(short)).toEqual({
      kind: "too-short",
    });
    expect(
      checkLaunchToken(withCookie(`twinllm_launch=${short}`), { kind: "too-short" }),
    ).toBe("too-short");
  });
});

describe("the cookie", () => {
  test("is read by its exact name, first value, among others", () => {
    expect(cookieValue("theme=dark; twinllm_launch=abc; x=1", "twinllm_launch")).toBe(
      "abc",
    );
    expect(cookieValue("twinllm_launch=a=b", "twinllm_launch")).toBe("a=b");
    expect(cookieValue("my_twinllm_launch=abc", "twinllm_launch")).toBeNull();
    expect(cookieValue("twinllm_launch=1; twinllm_launch=2", "twinllm_launch")).toBe("1");
    expect(cookieValue(null, "twinllm_launch")).toBeNull();
  });

  test("must match the key exactly", () => {
    const on = { kind: "on", token: KEY } as const;
    expect(checkLaunchToken(withCookie(`twinllm_launch=${KEY}`), on)).toBeNull();
    expect(checkLaunchToken(withCookie(), on)).toBe("missing");
    expect(checkLaunchToken(withCookie(`twinllm_launch=${KEY.toUpperCase()}`), on)).toBe(
      "wrong",
    );
    expect(checkLaunchToken(withCookie(`twinllm_launch=${KEY.slice(0, 32)}`), on)).toBe(
      "wrong",
    );
    expect(checkLaunchToken(withCookie(), { kind: "off" })).toBeNull();
  });
});

test("a refusal says nothing: 403 and no body", async () => {
  const response = launchRefusalResponse();
  expect(response.status).toBe(403);
  expect(await response.text()).toBe("");
});
