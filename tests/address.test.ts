import { expect, it, vi } from "vitest";
import { networkOf } from "../src/lib/address";

vi.mock("server-only", () => ({}));

it("counts a home's IPv6 addresses as one, however they are written", () => {
  for (const address of ["2001:db8:1:2::1", "2001:0DB8:1:2:ffff:1:2:3", "2001:db8:1:2:0:0:0:9"]) expect(networkOf(address)).toBe("2001:db8:1:2");
  expect(networkOf("2001:db8:1:3::1")).toBe("2001:db8:1:3");
  expect(networkOf("2001:db8::1")).toBe("2001:db8:0:0");
  expect(networkOf("::1")).toBe("0:0:0:0");
});

it("keeps IPv4 addresses apart", () => {
  expect(networkOf("203.0.113.7")).toBe("203.0.113.7");
  expect(networkOf("::ffff:203.0.113.7")).toBe("203.0.113.7");
});
