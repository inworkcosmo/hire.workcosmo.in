const { admin, db, getAuthedContext, sendError } = require('../../lib/aiAuth');

const ALLOWED_DECISIONS = new Set([
  'Selected - Move to Next Round',
  'Selected - Final / Offer',
  'On Hold',
  'Rejected',
  'No Show'
]);

function mapDecisionToStatus(decision) {
  if (decision.startsWith('Selected')) return 'Selected';
  if (decision === 'On Hold') return 'On Hold';
  if (decision === 'Rejected') return 'Rejected';
  if (decision === 'No Show') return 'No Show';
  return 'Done/Interviewed';
}

function validateScore(val, label) {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 1 || num > 10) {
    const err = new Error(`${label} must be a number between 1 and 10.`);
    err.statusCode = 400;
    throw err;
  }
  return Math.round(num);
}

module.exports = async (req, res) => {
  const origin = req.headers.origin || '';
  if (/^https:\/\/([a-z0-9-]+\.)*workcosmo\.in$/i.test(origin) || /^http:\/\/localhost(:\d+)?$/i.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const {
      interviewId,
      token,
      technical,
      communication,
      problemSolving,
      decision,
      notes
    } = req.body || {};

    if (!interviewId) {
      return res.status(400).json({ error: 'interviewId is required.' });
    }

    const interviewRef = db.collection('interviews').doc(String(interviewId));
    const interviewSnap = await interviewRef.get();
    if (!interviewSnap.exists) {
      return res.status(404).json({ error: 'Interview not found.' });
    }

    const interview = interviewSnap.data();
    let submittedBy = interview.interviewer || 'HOD / Interviewer';

    if (token) {
      if (!interview.feedbackToken || interview.feedbackToken !== String(token)) {
        return res.status(403).json({ error: 'Invalid feedback token.' });
      }
    } else {
      const { user, company } = await getAuthedContext(req, 'app');
      if (interview.companyId !== company.id) {
        return res.status(403).json({ error: 'Interview belongs to another workspace.' });
      }
      submittedBy = user.name || user.email || submittedBy;
    }

    const techScore = validateScore(technical, 'Technical / Role Fit');
    const commScore = validateScore(communication, 'Communication');
    const probScore = validateScore(problemSolving, 'Problem Solving / Culture Fit');

    if (!ALLOWED_DECISIONS.has(decision)) {
      return res.status(400).json({ error: 'Please select a valid suitability decision.' });
    }
    if (!notes || !String(notes).trim()) {
      return res.status(400).json({ error: 'Detailed feedback remarks are required.' });
    }

    const overallScore = Math.round(((techScore + commScore + probScore) / 30) * 100);
    const nextStatus = mapDecisionToStatus(decision);

    const feedback = {
      technical: techScore,
      communication: commScore,
      problemSolving: probScore,
      overallScore,
      decision,
      notes: String(notes).trim(),
      submittedBy,
      submittedAt: new Date().toISOString()
    };

    await interviewRef.update({
      feedback,
      feedbackSubmitted: true,
      pendingFeedback: false,
      status: nextStatus,
      feedbackSubmittedAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    return res.status(200).json({
      ok: true,
      status: nextStatus,
      feedback
    });
  } catch (error) {
    return sendError(res, error);
  }
};
