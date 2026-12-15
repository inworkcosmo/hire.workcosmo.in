function formatIcsDate(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(value = '') {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Build an RFC 5545 .ics calendar invite string for Resend attachments.
 */
function buildIcsInvite({
  uid,
  summary,
  description,
  location,
  startIso,
  durationMinutes = 60,
  organizerEmail = 'interviews@workcosmo.in',
  attendees = [],
  method = 'REQUEST'
}) {
  const start = new Date(startIso || Date.now());
  const validStart = Number.isNaN(start.getTime()) ? new Date() : start;
  const end = new Date(validStart.getTime() + durationMinutes * 60 * 1000);
  const now = new Date();

  const attendeeLines = attendees
    .filter(Boolean)
    .map((email) => `ATTENDEE;RSVP=TRUE;PARTSTAT=NEEDS-ACTION:mailto:${email.trim()}`);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Workcosmo Hire//Interview Scheduler//EN',
    'CALSCALE:GREGORIAN',
    `METHOD:${method}`,
    'BEGIN:VEVENT',
    `UID:${uid}@workcosmo.in`,
    `DTSTAMP:${formatIcsDate(now)}`,
    `DTSTART:${formatIcsDate(validStart)}`,
    `DTEND:${formatIcsDate(end)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    `LOCATION:${escapeIcsText(location || 'Online')}`,
    `ORGANIZER;CN=Workcosmo Hire:mailto:${organizerEmail}`,
    ...attendeeLines,
    method === 'CANCEL' ? 'STATUS:CANCELLED' : 'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR'
  ];

  return lines.join('\r\n');
}

async function sendResendEmail({ to, subject, html, text, attachments = [] }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return { sent: false, reason: 'RESEND_API_KEY is not configured' };
  }

  const from = process.env.EMAIL_FROM || 'Workcosmo Hire <interviews@workcosmo.in>';
  const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);
  if (!recipients.length) {
    return { sent: false, reason: 'No recipient email provided' };
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from,
      to: recipients,
      subject,
      html,
      text,
      attachments: attachments.map((att) => ({
        filename: att.filename,
        content: Buffer.from(att.content, 'utf8').toString('base64')
      }))
    })
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    return {
      sent: false,
      reason: payload.message || payload.error || `Resend error (${response.status})`
    };
  }

  return { sent: true, id: payload.id };
}

async function sendInterviewEmails({
  interviewId,
  companyName = 'Workcosmo Hire',
  candidateName,
  candidateEmail,
  jobTitle = 'Open Position',
  round = 'Interview Round',
  dateTime,
  mode = 'Online - Video Call',
  meetingLink,
  interviewerName = 'Hiring Manager',
  interviewerEmail,
  hodMeetLink,
  passkey = '',
  method = 'REQUEST'
}) {
  const when = dateTime ? new Date(dateTime).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'TBD';
  const organizerMatch = (process.env.EMAIL_FROM || '').match(/<([^>]+)>/);
  const organizerEmail = organizerMatch ? organizerMatch[1] : (process.env.EMAIL_FROM || 'interviews@workcosmo.in');
  const results = {};

  if (candidateEmail) {
    const ics = buildIcsInvite({
      uid: `interview-${interviewId}`,
      summary: `${companyName}: ${round} - ${jobTitle}`,
      description: `Interview with ${interviewerName}. Join link: ${meetingLink || 'TBD'}`,
      location: meetingLink || mode,
      startIso: dateTime,
      organizerEmail,
      attendees: [candidateEmail],
      method
    });

    const actionVerb = method === 'CANCEL' ? 'Cancelled' : 'Scheduled';
    results.candidate = await sendResendEmail({
      to: candidateEmail,
      subject: `Interview ${actionVerb}: ${jobTitle} (${round}) — ${companyName}`,
      html: `
        <div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#0f172a;">
          <h2 style="margin:0 0 12px;color:#2563eb;">Interview ${actionVerb}</h2>
          <p>Hi ${escapeHtml(candidateName || 'Candidate')},</p>
          <p>Your <strong>${escapeHtml(round)}</strong> for <strong>${escapeHtml(jobTitle)}</strong> at <strong>${escapeHtml(companyName)}</strong> is ${actionVerb.toLowerCase()}.</p>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin:16px 0;">
            <p style="margin:4px 0;"><strong>Date &amp; Time:</strong> ${escapeHtml(when)}</p>
            <p style="margin:4px 0;"><strong>Interviewer:</strong> ${escapeHtml(interviewerName)}</p>
            <p style="margin:4px 0;"><strong>Mode:</strong> ${escapeHtml(mode)}</p>
          </div>
          ${meetingLink && method !== 'CANCEL' ? `<p><a href="${escapeHtml(meetingLink)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:700;">Join Video Interview</a></p>` : ''}
          <p style="font-size:12px;color:#64748b;margin-top:20px;">A calendar invite (.ics) is attached to this email.</p>
        </div>
      `,
      text: `Hi ${candidateName || 'Candidate'}, your ${round} for ${jobTitle} at ${companyName} is ${actionVerb.toLowerCase()} for ${when}. Join: ${meetingLink || mode}`,
      attachments: [{ filename: 'interview-invite.ics', content: ics }]
    });
  }

  if (interviewerEmail) {
    const spaceInterviewUrl = 'https://space.workcosmo.in/?mode=interview';
    const joinTarget = hodMeetLink || meetingLink;
    const ics = buildIcsInvite({
      uid: `interview-hod-${interviewId}`,
      summary: `Conduct Interview: ${candidateName || 'Candidate'} (${round})`,
      description: `Candidate: ${candidateName || 'Candidate'} | Role: ${jobTitle}. Space Portal: ${spaceInterviewUrl} | Email: ${interviewerEmail}${passkey ? ` | Passkey: ${passkey}` : ''}`,
      location: spaceInterviewUrl,
      startIso: dateTime,
      organizerEmail,
      attendees: [interviewerEmail],
      method
    });

    results.interviewer = await sendResendEmail({
      to: interviewerEmail,
      subject: `Interview Assigned: ${candidateName || 'Candidate'} — ${jobTitle} (${round})`,
      html: `
        <div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#0f172a;">
          <h2 style="margin:0 0 12px;color:#7c3aed;">Interview Panel Assignment</h2>
          <p>Hi ${escapeHtml(interviewerName)},</p>
          <p>You have been assigned to conduct an interview for <strong>${escapeHtml(candidateName || 'Candidate')}</strong> (${escapeHtml(jobTitle)}).</p>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin:16px 0;">
            <p style="margin:4px 0;"><strong>Round:</strong> ${escapeHtml(round)}</p>
            <p style="margin:4px 0;"><strong>Date &amp; Time:</strong> ${escapeHtml(when)}</p>
            <p style="margin:4px 0;"><strong>Candidate:</strong> ${escapeHtml(candidateName || 'Candidate')}</p>
            <p style="margin:4px 0;"><strong>Your Email:</strong> ${escapeHtml(interviewerEmail)}</p>
            ${passkey ? `<p style="margin:8px 0 0;"><strong>Interview Passkey:</strong> <span style="display:inline-block;background:#ede9fe;color:#5b21b6;padding:4px 10px;border-radius:6px;font-family:monospace;font-weight:800;letter-spacing:1px;">${escapeHtml(passkey)}</span></p>` : ''}
          </div>
          ${method !== 'CANCEL' ? `
            <p><a href="${spaceInterviewUrl}" style="display:inline-block;background:#7c3aed;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:700;">Take Interview on Workcosmo Space</a></p>
            <p style="font-size:12px;color:#64748b;">Open Workcosmo Space &rarr; <strong>Take Interview</strong>, enter your email and passkey above to join the embedded meeting and submit the mandatory 1–10 scorecard.</p>
            ${joinTarget ? `<p style="font-size:12px;color:#64748b;">Direct room link: <a href="${escapeHtml(joinTarget)}">${escapeHtml(joinTarget)}</a></p>` : ''}
          ` : ''}
        </div>
      `,
      text: `Hi ${interviewerName}, you are assigned to interview ${candidateName || 'Candidate'} for ${jobTitle} (${round}) at ${when}. Open ${spaceInterviewUrl} with Email: ${interviewerEmail}${passkey ? ` and Passkey: ${passkey}` : ''}.`,
      attachments: [{ filename: 'interview-panel.ics', content: ics }]
    });
  }

  return results;
}

module.exports = {
  buildIcsInvite,
  sendResendEmail,
  sendInterviewEmails
};
