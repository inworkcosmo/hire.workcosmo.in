const crypto = require('crypto');
const { admin, db, getAuthedContext, sendError } = require('../../lib/aiAuth');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { company } = await getAuthedContext(req, 'share');
    const { candidateId } = req.body || {};
    if (!candidateId) {
      return res.status(400).json({ error: 'candidateId is required.' });
    }

    const candRef = db.collection('candidates').doc(String(candidateId));
    const candSnap = await candRef.get();
    if (!candSnap.exists) {
      return res.status(404).json({ error: 'Candidate not found.' });
    }

    const cand = candSnap.data();
    if (cand.companyId !== company.id) {
      return res.status(403).json({ error: 'Candidate belongs to another workspace.' });
    }

    let token = cand.shareToken;
    if (!token) {
      token = crypto.randomBytes(24).toString('hex');
      await candRef.update({
        shareToken: token,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
    }

    return res.status(200).json({ token });
  } catch (error) {
    return sendError(res, error);
  }
};
