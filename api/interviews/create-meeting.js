const crypto = require('crypto');
const { admin, db, getAuthedContext, sendError } = require('../../lib/aiAuth');
const { sendInterviewEmails } = require('../../lib/mailer');

function resolveBaseUrl(origin = '') {
  if (/^https:\/\/([a-z0-9-]+\.)*workcosmo\.in$/i.test(origin) || /^http:\/\/localhost:\d+$/i.test(origin)) {
    return origin.replace(/\/+$/, '');
  }
  return 'https://hire.workcosmo.in';
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { company } = await getAuthedContext(req, 'app');
    const dailyApiKey = process.env.DAILY_API_KEY;
    if (!dailyApiKey) {
      return res.status(500).json({ error: 'DAILY_API_KEY is not configured on the server.' });
    }

    const {
      interviewId,
      candidateName,
      candidateEmail,
      jobTitle,
      round,
      dateTime,
      mode = 'Online - Video Call',
      interviewerName,
      interviewerEmail,
      passkey,
      origin
    } = req.body || {};

    if (!interviewId) {
      return res.status(400).json({ error: 'interviewId is required.' });
    }

    const startMs = dateTime ? new Date(dateTime).getTime() : Date.now();
    const safeStart = Number.isNaN(startMs) ? Date.now() : Math.max(startMs, Date.now());
    const expSeconds = Math.floor((safeStart + 4 * 60 * 60 * 1000) / 1000);
    const roomName = `wc-${company.id.slice(0, 12)}-${Date.now().toString(36)}`.replace(/[^a-zA-Z0-9_-]/g, '');

    const dailyRes = await fetch('https://api.daily.co/v1/rooms', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${dailyApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: roomName,
        privacy: 'public',
        properties: {
          exp: expSeconds,
          enable_prejoin_ui: true,
          enable_chat: true,
          enable_screenshare: true
        }
      })
    });

    const room = await dailyRes.json().catch(() => ({}));
    if (!dailyRes.ok || !room.url) {
      return res.status(dailyRes.status || 502).json({
        error: room.info || room.error || 'Failed to create Daily.co room.'
      });
    }

    const feedbackToken = crypto.randomBytes(24).toString('hex');
    const baseUrl = resolveBaseUrl(origin || req.headers.origin || '');
    const hodMeetLink = `${baseUrl}/meet.html?interviewId=${encodeURIComponent(interviewId)}&token=${encodeURIComponent(feedbackToken)}`;

    const emailResult = await sendInterviewEmails({
      interviewId,
      companyName: company.companyName || company.name || 'Workcosmo Hire',
      candidateName,
      candidateEmail,
      jobTitle,
      round,
      dateTime,
      mode,
      meetingLink: room.url,
      interviewerName,
      interviewerEmail,
      hodMeetLink,
      passkey: passkey || '',
      method: 'REQUEST'
    });

    await db.collection('companies').doc(company.id).set({
      usageCounters: {
        dailyMeetings: admin.firestore.FieldValue.increment(1)
      },
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true }).catch(() => {});

    return res.status(200).json({
      meetingLink: room.url,
      dailyRoomName: room.name,
      feedbackToken,
      hodMeetLink,
      emailResult
    });
  } catch (error) {
    return sendError(res, error);
  }
};
