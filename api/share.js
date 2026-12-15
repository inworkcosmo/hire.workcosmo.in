const handlers = {
  'create-token': require('../lib/share/create-token'),
  'candidate': require('../lib/share/candidate')
};

module.exports = async (req, res) => {
  const action = String(req.query?.action || '').trim();
  const handler = handlers[action];
  if (!handler) {
    return res.status(404).json({ error: 'Unknown share action.' });
  }
  return handler(req, res);
};
