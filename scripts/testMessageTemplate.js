const assert = require("node:assert/strict");

const {
  renderTemplate,
  validateRenderedMessage,
} = require("../utils/message-template");

// Normal variable substitution
assert.equal(
  renderTemplate(
    "Hey {{username}}, visit {{productLink}}",
    {
      username: "nived",
      productLink: "https://example.com",
    }
  ),
  "Hey nived, visit https://example.com"
);

// Whitespace inside variables
assert.equal(
  renderTemplate("Hey {{ username }}", {
    username: "nived",
  }),
  "Hey nived"
);

// Unknown variables
assert.equal(
  validateRenderedMessage(
    "Hey {{unknown}}",
    1000
  ).valid,
  false
);

// Empty message
assert.equal(
  validateRenderedMessage("", 1000).valid,
  false
);

// Oversized message
assert.equal(
  validateRenderedMessage(
    "a".repeat(1001),
    1000
  ).valid,
  false
);

// Valid message
assert.equal(
  validateRenderedMessage(
    "Here is your product link!",
    1000
  ).valid,
  true
);

console.log("All message template tests passed");