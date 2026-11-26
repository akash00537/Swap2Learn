import { escapeHtml, get, post, put } from './api.js';

const feedbackFields = {
  learner_to_teacher: ['teaching_clarity', 'skill_accuracy', 'goal_achievement', 'communication', 'satisfaction'],
  teacher_to_learner: ['participation', 'reliability', 'attendance', 'communication', 'satisfaction']
};

function localDateTimeMinimum() {
  const date = new Date(Date.now() + 5 * 60 * 1000);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function localDateTimeInZone(instant, zone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date(instant));
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}

function ratingField(name) {
  const label = name.replaceAll('_', ' ').replace(/\b\w/g, character => character.toUpperCase());
  return `<label for="feedback-${name}">${escapeHtml(label)}</label>
    <select id="feedback-${name}" name="${name}" required>
      <option value="">Choose a score</option>
      <option value="5">5 · Excellent</option>
      <option value="4">4 · Good</option>
      <option value="3">3 · Okay</option>
      <option value="2">2 · Poor</option>
      <option value="1">1 · Very poor</option>
    </select>`;
}

function sharedFeedback(session) {
  if (session.feedback?.length !== 2) return '';
  return `<details class="session-shared-feedback">
    <summary>View exchanged feedback</summary>
    ${session.feedback.map(item => {
      const metrics = Object.entries(item)
        .filter(([key, value]) => value !== null && ['teaching_clarity', 'skill_accuracy', 'goal_achievement', 'participation', 'reliability', 'attendance', 'communication', 'satisfaction'].includes(key))
        .map(([key, value]) => `<li>${escapeHtml(key.replaceAll('_', ' '))}: ${Number(value)}/5</li>`)
        .join('');
      return `<section><h4>${item.feedback_type === 'learner_to_teacher' ? 'Learner feedback' : 'Teacher feedback'}</h4>
        <ul>${metrics}</ul>${item.review ? `<p>${escapeHtml(item.review)}</p>` : ''}</section>`;
    }).join('')}
  </details>`;
}

export async function initSessionsPage() {
  const form = document.getElementById('session-proposal-form');
  const requestSelect = document.getElementById('session-request');
  const directionSelect = document.getElementById('session-direction');
  const sessionsList = document.getElementById('sessions-list');
  const errorBanner = document.getElementById('session-error');
  const notice = document.getElementById('session-notice');
  const currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  document.getElementById('session-timezone').textContent = `Times use your local zone: ${timeZone}`;
  document.getElementById('session-start').min = localDateTimeMinimum();

  let requests = [];
  let sessions = [];

  function populateDirections() {
    const request = requests.find(item => item.id === requestSelect.value);
    directionSelect.replaceChildren(new Option(request ? 'Choose who teaches' : 'Choose a match first', ''));
    directionSelect.disabled = !request;
    if (!request) return;
    if (request.offered_skill_id) {
      directionSelect.add(new Option(`${request.addressee_username} teaches ${request.offered_skill}`, 'addressee_teaches'));
    }
    if (request.wanted_skill_id) {
      directionSelect.add(new Option(`${request.requester_username} teaches ${request.wanted_skill}`, 'requester_teaches'));
    }
  }

  function scheduleFields(session = null) {
    const localStart = session ? localDateTimeInZone(session.starts_at, timeZone) : '';
    return `<label>Date and local time</label>
      <input type="datetime-local" name="starts_at" min="${localDateTimeMinimum()}" value="${localStart}" required>
      <label>Duration</label>
      <select name="duration_minutes" required>
        ${[30, 45, 60, 90, 120].map(minutes => `<option value="${minutes}" ${Number(session?.duration_minutes || 60) === minutes ? 'selected' : ''}>${minutes} minutes</option>`).join('')}
      </select>
      <label>Learning goal</label>
      <textarea name="learning_goal" minlength="5" maxlength="1000" required>${escapeHtml(session?.learning_goal || '')}</textarea>
      <label>Agenda</label>
      <textarea name="agenda" minlength="5" maxlength="2000" required>${escapeHtml(session?.agenda || '')}</textarea>
      <label>Meeting link (optional)</label>
      <input type="url" name="meeting_url" maxlength="1000" value="${escapeHtml(session?.meeting_url || '')}" placeholder="https://meet.google.com/...">`;
  }

  function feedbackForm(session) {
      if (session.my_feedback) {
        return `<p class="feedback-done">Your ${session.my_feedback === 'learner_to_teacher' ? 'learner' : 'teacher'} feedback is submitted. ${session.feedback?.length === 2 ? 'Both feedback forms are now shared.' : 'Your partner’s feedback stays private until they submit theirs.'}</p>${sharedFeedback(session)}`;
      }
    const feedbackType = session.learner_id === currentUser.id ? 'learner_to_teacher' : 'teacher_to_learner';
    const title = feedbackType === 'learner_to_teacher' ? 'Rate your teacher' : 'Rate your learner';
    return `<form class="session-feedback-form" data-session-feedback="${session.id}">
      <h3>${title}</h3>
      ${feedbackFields[feedbackType].map(ratingField).join('')}
      <label for="feedback-review-${session.id}">Optional note</label>
      <textarea id="feedback-review-${session.id}" name="review" maxlength="1000"></textarea>
      <button type="submit">Submit feedback</button>
    </form>`;
  }

  function renderSessions() {
    if (!sessions.length) {
      sessionsList.innerHTML = '<p class="empty-state">No sessions yet. Propose one after a match is accepted.</p>';
      return;
    }
    sessionsList.innerHTML = sessions.map(session => {
      const isRequester = session.requester_id === currentUser.id;
      const peerName = isRequester ? session.addressee_username : session.requester_username;
      const start = new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium', timeStyle: 'short', timeZone: session.time_zone
      }).format(new Date(session.starts_at));
      const status = escapeHtml(session.status.replaceAll('_', ' '));
      let actions = '';
      if (session.status === 'proposed' && session.proposed_by !== currentUser.id) {
        actions += `<button data-session-action="accept" data-id="${session.id}">Accept time</button>
          <button class="btn-secondary" data-session-action="decline" data-id="${session.id}">Decline</button>`;
      }
      if (['proposed', 'confirmed'].includes(session.status)) {
        actions += `<button class="btn-secondary" data-session-action="cancel" data-id="${session.id}">Cancel session</button>
          <button class="btn-secondary" data-session-action="dispute" data-id="${session.id}">Report an issue</button>
          <details class="session-reschedule">
            <summary>Suggest another time</summary>
            <form data-session-reschedule="${session.id}">${scheduleFields(session)}<button type="submit">Send new proposal</button></form>
          </details>`;
      }
      if (session.status === 'confirmed') {
        actions += `<div class="session-confirm-actions">
          <button data-session-action="happened" data-id="${session.id}">Confirm session happened</button>
          <button class="btn-secondary" data-session-action="not-happened" data-id="${session.id}">It did not happen</button>
        </div>`;
      }
      const meetingLink = session.meeting_url
        ? `<a class="session-join-link" href="${escapeHtml(session.meeting_url)}" target="_blank" rel="noopener noreferrer">Open meeting link</a>`
        : '<p class="field-hint">No meeting link added.</p>';
      return `<article class="card session-card">
        <div class="session-card-heading"><div><h3>${escapeHtml(session.skill_name)} with ${escapeHtml(peerName)}</h3>
          <p>${escapeHtml(session.teacher_username)} teaches ${escapeHtml(session.skill_name)} to ${escapeHtml(session.learner_username)}</p></div>
          <span class="session-status">${status}</span></div>
        <dl class="session-details">
          <div><dt>When</dt><dd>${escapeHtml(start)} (${escapeHtml(session.time_zone)})</dd></div>
          <div><dt>Duration</dt><dd>${Number(session.duration_minutes)} minutes</dd></div>
          <div><dt>Learning goal</dt><dd>${escapeHtml(session.learning_goal)}</dd></div>
          <div><dt>Agenda</dt><dd>${escapeHtml(session.agenda)}</dd></div>
        </dl>
        ${meetingLink}${actions}
        ${session.status === 'completed' ? feedbackForm(session) : ''}
      </article>`;
    }).join('');
    bindSessionActions();
  }

  function renderRequests(preferredId = '') {
    const activeRequestIds = new Set(sessions.filter(session => ['proposed', 'confirmed'].includes(session.status)).map(session => session.match_request_id));
    const acceptedRequests = requests.filter(request => request.status === 'accepted');
    const eligible = acceptedRequests.filter(request =>
      (request.offered_skill_id || request.wanted_skill_id) && !activeRequestIds.has(request.id)
    );
    requestSelect.replaceChildren(new Option('Choose a match', ''));
    eligible.forEach(request => {
      const peer = request.requester_id === currentUser.id ? request.addressee_username : request.requester_username;
      requestSelect.add(new Option(`${peer} · ${request.offered_skill || request.wanted_skill || 'Skill exchange'}`, request.id));
    });
    const requested = preferredId || new URLSearchParams(location.search).get('request') || '';
    if (eligible.some(request => request.id === requested)) requestSelect.value = requested;
    populateDirections();
    form.hidden = eligible.length === 0;
    if (!eligible.length) {
      notice.textContent = acceptedRequests.length
        ? 'Accepted connections without a matched skill cannot schedule sessions. Find a shared skill and send a skill request from My Matches.'
        : 'No accepted skill matches need a session proposal right now. Active sessions appear below.';
    }
    else notice.textContent = '';
  }

  async function loadData(preferredId = '') {
    if (errorBanner) errorBanner.textContent = '';
    try {
      [requests, sessions] = await Promise.all([get('/requests'), get('/sessions')]);
      renderRequests(preferredId);
      renderSessions();
    } catch (error) {
      if (errorBanner) errorBanner.textContent = error.message;
      sessionsList.innerHTML = '';
    }
  }

  async function sendProposal(requestId, direction, fields) {
    const localStart = fields.starts_at;
    const startsAt = new Date(localStart);
    if (Number.isNaN(startsAt.valueOf())) throw new Error('Choose a valid session date and time');
    return post('/sessions', {
      match_request_id: requestId,
      direction,
      starts_at: startsAt.toISOString(),
      time_zone: timeZone,
      duration_minutes: Number(fields.duration_minutes),
      learning_goal: fields.learning_goal.trim(),
      agenda: fields.agenda.trim(),
      meeting_url: fields.meeting_url.trim() || null
    });
  }

  function bindSessionActions() {
    sessionsList.querySelectorAll('[data-session-action]').forEach(button => {
      button.addEventListener('click', async () => {
        const action = button.dataset.sessionAction;
        button.disabled = true;
        if (errorBanner) errorBanner.textContent = '';
        try {
          if (action === 'happened' || action === 'not-happened') {
            await put(`/sessions/${button.dataset.id}/complete`, { happened: action === 'happened' });
          } else {
            await put(`/sessions/${button.dataset.id}/respond`, { action });
          }
          await loadData();
        } catch (error) {
          if (errorBanner) errorBanner.textContent = error.message;
          button.disabled = false;
        }
      });
    });

    sessionsList.querySelectorAll('[data-session-reschedule]').forEach(rescheduleForm => {
      rescheduleForm.addEventListener('submit', async event => {
        event.preventDefault();
        const button = rescheduleForm.querySelector('button[type="submit"]');
        button.disabled = true;
        const fields = Object.fromEntries(new FormData(rescheduleForm));
        try {
          await put(`/sessions/${rescheduleForm.dataset.sessionReschedule}/respond`, {
            action: 'reschedule', starts_at: new Date(fields.starts_at).toISOString(),
            time_zone: timeZone, duration_minutes: Number(fields.duration_minutes),
            learning_goal: fields.learning_goal, agenda: fields.agenda, meeting_url: fields.meeting_url
          });
          await loadData();
        } catch (error) {
          if (errorBanner) errorBanner.textContent = error.message;
          button.disabled = false;
        }
      });
    });

    sessionsList.querySelectorAll('[data-session-feedback]').forEach(feedbackFormElement => {
      feedbackFormElement.addEventListener('submit', async event => {
        event.preventDefault();
        const button = feedbackFormElement.querySelector('button[type="submit"]');
        button.disabled = true;
        const values = Object.fromEntries(new FormData(feedbackFormElement));
        for (const name of feedbackFields[feedbackFormElement.querySelector('select[name="teaching_clarity"]') ? 'learner_to_teacher' : 'teacher_to_learner']) {
          values[name] = Number(values[name]);
        }
        try {
          await post(`/sessions/${feedbackFormElement.dataset.sessionFeedback}/feedback`, values);
          await loadData();
        } catch (error) {
          if (errorBanner) errorBanner.textContent = error.message;
          button.disabled = false;
        }
      });
    });
  }

  requestSelect.addEventListener('change', populateDirections);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = document.getElementById('session-propose-btn');
    button.disabled = true;
    if (errorBanner) errorBanner.textContent = '';
    try {
      const fields = {
        starts_at: document.getElementById('session-start').value,
        duration_minutes: document.getElementById('session-duration').value,
        learning_goal: document.getElementById('session-goal').value,
        agenda: document.getElementById('session-agenda').value,
        meeting_url: document.getElementById('session-meeting-url').value
      };
      await sendProposal(requestSelect.value, directionSelect.value, fields);
      form.reset();
      document.getElementById('session-start').min = localDateTimeMinimum();
      await loadData();
      window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
    } catch (error) {
      if (errorBanner) errorBanner.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  await loadData();
}
