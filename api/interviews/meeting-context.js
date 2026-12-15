const { db, sendError } = require('../../lib/aiAuth');

module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { interviewId, token } = req.query || {};
    if (!interviewId || !token) {
      return res.status(400).json({ error: 'Missing interviewId or token.' });
    }

    const interviewSnap = await db.collection('interviews').doc(String(interviewId)).get();
    if (!interviewSnap.exists) {
      return res.status(404).json({ error: 'Interview not found.' });
    }

    const interview = interviewSnap.data();
    if (!interview.feedbackToken || interview.feedbackToken !== String(token)) {
      return res.status(403).json({ error: 'Invalid or expired meeting token.' });
    }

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
      interviewId: interviewSnap.id,
      companyName,
      candidateName,
      jobTitle,
      round: interview.round || 'Interview Round',
      dateTime: interview.dateTime || '',
      interviewer: interview.interviewer || 'Interviewer',
      meetingLink: interview.meetingLink || '',
      status: interview.status || 'Scheduled',
      feedbackSubmitted: interview.feedbackSubmitted === true,
      feedback: interview.feedback || null
    });
  } catch (error) {
    return sendError(res, error);
  }
};
