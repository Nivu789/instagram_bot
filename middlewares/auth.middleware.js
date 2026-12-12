const crypto = require("crypto");

const authenticateAdmin = (req, res, next) => {
  const apiKey = req.headers["x-api-key"];
  const expectedKey = process.env.ADMIN_API_KEY;

  res.setHeader("Cache-Control", "no-store");

  if (!expectedKey || expectedKey.length < 32) {
    return res.status(503).json({
      success: false,
      message: "Authentication is not configured",
    });
  }

  if (typeof apiKey !== "string") {
    return res.status(401).json({
      success: false,
      message: "Unauthorized",
    });
  }

  const provided = Buffer.from(apiKey);
  const expected = Buffer.from(expectedKey);

  if (
    provided.length !== expected.length ||
    !crypto.timingSafeEqual(provided, expected)
  ) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized",
    });
  }

  next();
};

module.exports = authenticateAdmin;