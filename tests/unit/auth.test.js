describe("auth middleware", () => {
  const originalToken = process.env.AUTH_TOKEN;

  beforeEach(() => {
    jest.resetModules();
    process.env.AUTH_TOKEN = "secret";
  });

  afterEach(() => {
    process.env.AUTH_TOKEN = originalToken;
  });

  test("allows a matching bearer token", () => {
    const auth = require("../../src/middleware/auth");
    const req = { get: jest.fn(() => "Bearer secret") };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const next = jest.fn();

    auth(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  test("rejects missing or wrong bearer token", () => {
    const auth = require("../../src/middleware/auth");
    const req = { get: jest.fn(() => "Bearer wrong") };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };

    auth(req, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(401);
  });
});
