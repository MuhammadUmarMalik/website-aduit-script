const config = require("../config");

function auth(req, res, next) {
  const header = req.get("authorization") || "";
  const expected = `Bearer ${config.authToken}`;

  if (!config.authToken || header !== expected) {
    return res.status(401).json({ error: "Unauthorized." });
  }

  return next();
}

module.exports = auth;
