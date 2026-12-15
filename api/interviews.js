const handlers = {
  'create-meeting': require('../lib/interviews/create-meeting'),
  'send-invite': require('../lib/interviews/send-invite'),
  'meeting-context': require('../lib/interviews/meeting-context'),
  'submit-feedback': require('../lib/interviews/submit-feedback'),
  'hod-unlock': require('../lib/interviews/hod-unlock')
};

module.exports = async (req, res) => {
  const origin = req.headers.origin || '';
  if (/^https:\/\/([a-z0-9-]+\.)*workcosmo\.in$/i.test(origin) || /^http:\/\/localhost(:\d+)?$/i.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const action = String(req.query?.action || '').trim();
  const handler = handlers[action];
  if (!handler) {
    return res.status(404).json({ error: 'Unknown interview action.' });
  }
  return handler(req, res);
};
