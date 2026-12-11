const verifyWebhook = (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (
    mode === "subscribe" &&
    token === process.env.INSTAGRAM_VERIFY_TOKEN
  ) {
    console.log("Instagram webhook verified!");

    return res.status(200).send(challenge);
  }

  return res.sendStatus(403);
};

const handleWebhook = (req, res) => {
  console.log(
    "Incoming webhook:",
    JSON.stringify(req.body, null, 2)
  );

  return res.sendStatus(200);
};

module.exports = {
  verifyWebhook,
  handleWebhook,
};