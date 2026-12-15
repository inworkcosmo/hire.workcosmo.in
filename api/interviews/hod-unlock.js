const crypto = require('crypto');
const { db, sendError } = require('../../lib/aiAuth');

function sha256Hex(value = '') {
  return crypto.createHash('sha256').update(String(value).trim()).digest('hex');
}

function safeEqual(a = '', b = '') {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (!bufA.length || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

module.exports = async (req, res) => {
  const origin = req.headers.origin || '';
  if (/^https:\/\/([a-z0-9-]+\.)*workcosmo\.in$/i.test(origin) || /^http:\/\/localhost(:\d+)?$/i.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { email, passkey } = req.body || {};
    const normEmail = String(email || '').trim().toLowerCase();
    const rawPasskey = String(passkey || '').trim();
    if (!normEmail || !rawPasskey) {
      return res.status(400).json({ error: 'Email and passkey are required.' });
    }

    const inputHash = sha256Hex(rawPasskey);
    const snap = await db.collection('interviews')
      .where('interviewerEmail', '==', normEmail)
      .limit(25)
      .get();

    const matchedDoc = snap.docs.find((docSnap) => {
      const d = docSnap.data();
      return d.passkeyHash && safeEqual(d.passkeyHash, inputHash);
    });

    if (!matchedDoc) {
      return res.status(401).json({ error: 'Invalid email or interview passkey.' });
    }

    const interview = matchedDoc.data();
    let candidateName = 'Candidate';
    let jobTitle = 'Open Position';
    if (interview.candidateId) {
      const candSnap = await db.collection('candidates').doc(interview.candidateId).get();
      if (candSnap.exists) {
        const cand = candSnap.data();
        candidateName = cand.name || candidateName;
        if (cand.jobId) {
          const jobSnap = await db.collection('jobs').doc(cand.jobId).get();
          if (jobSnap.exists) jobTitle = jobSnap.data().title || jobTitle;
        }
      }
    }

    let companyName = 'Workcosmo Hire';
    if (interview.companyId) {
      const compSnap = await db.collection('companies').doc(interview.companyId).get();
      if (compSnap.exists) {
        companyName = compSnap.data().companyName || compSnap.data().name || companyName;
      }
    }

    return res.status(200).json({
      interviewId: matchedDoc.id,
      companyName,
      candidateName,
      jobTitle,
      round: interview.round || 'Interview Round',
      dateTime: interview.dateTime || '',
      interviewer: interview.interviewer || normEmail,
      meetingLink: interview.meetingLink || '',
      feedbackToken: interview.feedbackToken || '',
      feedbackSubmitted: interview.feedbackSubmitted === true,
      feedback: interview.feedback || null
    });
  } catch (error) {
    return sendError(res, error);
  }
};
