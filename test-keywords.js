const {
  shouldTriggerAutomation,
} = require("./utils/keyword-matcher");

const comments = [
  "link",
  "LINK",
  "Link ❤️",
  "😍link😍",
  "Link please",
  "Link!!!",
  "Send me the link",
  "Beautiful",
  "😍😍😍",
  "Blink",
  "LinkedIn",
  "Links",
  "ＬＩＮＫ",
];

const keywordAutomation = {
  triggerMode: "keyword",
  keywords: ["link"],
};

const anyCommentAutomation = {
  triggerMode: "any",
  keywords: [],
};

console.table(
  comments.map((comment) => ({
    comment,

    keywordMode: shouldTriggerAutomation(
      keywordAutomation,
      comment
    ),

    anyCommentMode: shouldTriggerAutomation(
      anyCommentAutomation,
      comment
    ),
  }))
);