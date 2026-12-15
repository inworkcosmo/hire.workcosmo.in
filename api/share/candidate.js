const crypto = require('crypto');
const { db, sendError } = require('../../lib/aiAuth');

function safeEqual(a = '', b = '') {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (!bufA.length || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { id, token } = req.query || {};
    if (!id || !token) {
      return res.status(400).json({ error: 'Missing candidate id or token.' });
    }

    const candSnap = await db.collection('candidates').doc(String(id)).get();
    if (!candSnap.exists) {
      return res.status(404).json({ error: 'Candidate not found.' });
    }

    const c = candSnap.data();
    if (!c.shareToken || !safeEqual(c.shareToken, String(token))) {
      return res.status(403).json({ error: 'Invalid or expired share token.' });
    }

    if (c.companyId) {
      const compSnap = await db.collection('companies').doc(c.companyId).get();
      if (!compSnap.exists || compSnap.data().status !== 'active') {
        return res.status(403).json({ error: 'Workspace is inactive.' });
      }
      const modulesEnabled = compSnap.data().modulesEnabled || {};
      if (modulesEnabled.hire === false) {
        return res.status(403).json({ error: 'Hire module is not enabled for this workspace.' });
      }
    }

    let jobTitle = c.jobTitle || c.appliedFor || '';
    if (!jobTitle && c.jobId) {
      const jobSnap = await db.collection('jobs').doc(String(c.jobId)).get();
      if (jobSnap.exists && jobSnap.data().title) {
        jobTitle = jobSnap.data().title;
      }
    }

    let portalSettings = null;
    if (c.companyId) {
      const psSnap = await db.collection('settings').doc(`publicPortal_${c.companyId}`).get();
      if (psSnap.exists) portalSettings = psSnap.data();
    }
    if (!portalSettings) {
      const fallbackSnap = await db.collection('settings').doc('publicPortal').get();
      if (fallbackSnap.exists) portalSettings = fallbackSnap.data();
    }

    return res.status(200).json({
      candidate: {
        name: c.name || 'Unknown',
        email: c.email || '',
        phone: c.phone || '',
        gender: c.gender || '',
        address: c.address || '',
        city: c.city || c.location || '',
        experience: c.experience || '',
        qualification: c.qualification || '',
        currentCompany: c.currentCompany || '',
        designation: c.designation || c.currentDesignation || '',
        skills: c.skills || '',
        source: c.source || '',
        stage: c.stage || 'Applied',
        currentCTC: c.currentCTC || '',
        expectedCTC: c.expectedCTC || '',
        noticePeriod: c.noticePeriod || '',
        notes: c.notes || c.coverLetter || c.remarks || '',
        tags: Array.isArray(c.tags) ? c.tags : [],
        resumeUrl: c.resumeUrl || c.cvUrl || c.fileUrl || '',
        createdAt: c.createdAt?.toDate ? c.createdAt.toDate().toISOString() : (c.createdAt || ''),
        jobTitle: jobTitle || 'Position not specified',
        companyId: c.companyId || ''
      },
      portalSettings
    });
  } catch (error) {
    return sendError(res, error);
  }
};
