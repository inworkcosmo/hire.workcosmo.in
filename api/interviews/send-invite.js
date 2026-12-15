const { db, getAuthedContext, sendError } = require('../../lib/aiAuth');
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
    const {
      interviewId,
      candidateName,
      candidateEmail,
      jobTitle,
      round,
      dateTime,
      mode,
      meetingLink,
      interviewerName,
      interviewerEmail,
      feedbackToken,
      passkey,
      method = 'REQUEST',
      origin
    } = req.body || {};

    if (!interviewId) {
      return res.status(400).json({ error: 'interviewId is required.' });
    }

    const snap = await db.collection('interviews').doc(interviewId).get();
    const stored = snap.exists ? snap.data() : {};
    if (snap.exists && stored.companyId !== company.id) {
      return res.status(403).json({ error: 'Interview belongs to another workspace.' });
    }

    const token = feedbackToken || stored.feedbackToken || '';
    const baseUrl = resolveBaseUrl(origin || req.headers.origin || '');
    const hodMeetLink = token
      ? `${baseUrl}/meet.html?interviewId=${encodeURIComponent(interviewId)}&token=${encodeURIComponent(token)}`
      : (meetingLink || stored.meetingLink || '');

    const emailResult = await sendInterviewEmails({
      interviewId,
      companyName: company.companyName || company.name || 'Workcosmo Hire',
      candidateName: candidateName || stored.candidateName,
      candidateEmail: candidateEmail || stored.candidateEmail,
      jobTitle: jobTitle || stored.jobTitle,
      round: round || stored.round,
      dateTime: dateTime || stored.dateTime,
      mode: mode || stored.mode,
      meetingLink: meetingLink || stored.meetingLink,
      interviewerName: interviewerName || stored.interviewer,
      interviewerEmail: interviewerEmail || stored.interviewerEmail,
      hodMeetLink,
      passkey: passkey || '',
      method
    });

    return res.status(200).json({ ok: true, hodMeetLink, emailResult });
  } catch (error) {
    return sendError(res, error);
  }
};
