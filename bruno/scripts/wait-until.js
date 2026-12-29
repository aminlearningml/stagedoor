// Some answers come a few seconds later, such as an email. This asks the same question every
// second until the answer is right, or for 30 seconds. Then Bruno sends the request itself.
module.exports = async function waitUntil(req, isRight) {
  const { id, variables } = req.getBody();
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const response = await bru.sendRequest({
      method: "POST",
      url: bru.interpolate(req.getUrl()),
      headers: {
        "content-type": "application/json",
        "x-app-key": bru.interpolate("{{appKey}}"),
        authorization: bru.interpolate("Bearer {{token}}"),
      },
      data: { id, variables: JSON.parse(bru.interpolate(variables)) },
    });
    if (response.data?.data && isRight(response.data.data)) return;
    await bru.sleep(1000);
  }
};
