const normalizeText = (value) => {
  if (typeof value !== "string") {
    return "";
  }

  return value
    .normalize("NFKC")
    .toLowerCase()

    // Remove emoji variation selectors and
    // invisible formatting characters
    .replace(/[\uFE0E\uFE0F\p{Cf}]/gu, "")

    // Replace emojis and punctuation with spaces
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")

    // Normalize whitespace
    .trim()
    .replace(/\s+/g, " ");
};

const matchesKeyword = (commentText, keywords) => {
  if (!Array.isArray(keywords)) {
    return false;
  }

  const normalizedComment = normalizeText(commentText);

  if (!normalizedComment) {
    return false;
  }

  const paddedComment = ` ${normalizedComment} `;

  return keywords.some((keyword) => {
    const normalizedKeyword = normalizeText(keyword);

    if (!normalizedKeyword) {
      return false;
    }

    return paddedComment.includes(
      ` ${normalizedKeyword} `
    );
  });
};

const shouldTriggerAutomation = (
  automation,
  commentText
) => {
  // Backward compatibility for existing automations
  const triggerMode =
    automation.triggerMode ?? "keyword";

  if (triggerMode === "any") {
    return true;
  }

  if (triggerMode === "keyword") {
    return matchesKeyword(
      commentText,
      automation.keywords
    );
  }

  return false;
};

module.exports = {
  normalizeText,
  matchesKeyword,
  shouldTriggerAutomation,
};