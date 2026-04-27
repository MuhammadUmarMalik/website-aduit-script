const validateUrl = require("../../src/utils/validateUrl");

describe("validateUrl", () => {
  test("accepts http and https URLs", () => {
    expect(validateUrl("https://example.com").valid).toBe(true);
    expect(validateUrl("http://example.com").valid).toBe(true);
  });

  test("rejects missing, invalid, and unsupported URLs", () => {
    expect(validateUrl("").valid).toBe(false);
    expect(validateUrl("not-a-url").valid).toBe(false);
    expect(validateUrl("ftp://example.com").valid).toBe(false);
  });
});
