import { escapeHtml, get, post, put } from './api.js';

export async function initRequestsPage() {
	const receivedList = document.getElementById('received-list');
	const sentList = document.getElementById('sent-list');
	const errorBanner = document.getElementById('req-error');
	const statusFilter = document.getElementById('req-status-filter');
	const refreshButton = document.getElementById('req-refresh-btn');
	const tabs = [...document.querySelectorAll('.tab-btn[data-tab]')];
	const panels = [...document.querySelectorAll('.tab-panel[data-panel]')];

	if (!receivedList && !sentList) return;

	let currentUser;
	try {
		currentUser = JSON.parse(localStorage.getItem('currentUser'));
	} catch {
		currentUser = null;
	}

	let requests = [];

	function setActiveTab(target) {
		tabs.forEach((tab) => {
			tab.classList.toggle('tab-active', tab.dataset.tab === target);
		});

		panels.forEach((panel) => {
			panel.classList.toggle('tab-hidden', panel.dataset.panel !== target);
		});
	}

	function renderList(list, incoming) {
		if (!list) return;

		const userId = String(currentUser.id);
		const matchingRequests = requests.filter((request) => {
			const belongsInList = incoming
				? String(request.addressee_id) === userId
				: String(request.requester_id) === userId;
			const matchesStatus = !statusFilter.value || request.status === statusFilter.value;
			return belongsInList && matchesStatus;
		});

		list.innerHTML = matchingRequests.map((request) => {
			const name = incoming ? request.requester_username : request.addressee_username;
			const peerId = incoming ? request.requester_id : request.addressee_id;
			let actions = '';
			const hasSkillMatch = Boolean(request.offered_skill || request.wanted_skill);
			const skillSummary = hasSkillMatch
				? `${request.offered_skill || 'No skill selected'} → ${request.wanted_skill || 'No skill selected'}`
				: 'General connection request';

			if (request.status === 'pending' && incoming) {
				actions = `<button data-action="accept" data-id="${request.id}">Accept</button> <button data-action="reject" data-id="${request.id}">Reject</button>`;
			} else if (request.status === 'pending' && !incoming) {
				actions = `<button data-action="cancel" data-id="${request.id}">Cancel request</button>`;
			} else if (request.status === 'accepted') {
				actions = hasSkillMatch
					? `<a class="btn-primary" href="sessions.html?request=${encodeURIComponent(request.id)}">Plan or view session</a>`
					: `<p>Connection accepted. To plan a learning session, find a shared skill and send a skill request from <a href="match.html">My Matches</a>.</p>`;
			}

			const rating = request.status === 'completed'
				? `<p>Both users confirmed the exchange. Session feedback is available on the Sessions page.</p><a class="btn-primary" href="sessions.html?request=${encodeURIComponent(request.id)}">View session and feedback</a>`
				: '';

			return `<div class="card">
				<b>${escapeHtml(name)}</b>
				<p>${escapeHtml(skillSummary)}</p>
				<p>Status: ${escapeHtml(request.status)}</p>
				${actions}${rating}
				<div class="request-safety-actions">
					<button class="btn-secondary" data-action="report" data-user-id="${peerId}">Report</button>
					<button class="btn-secondary" data-action="block" data-user-id="${peerId}">Block</button>
				</div>
			</div>`;
		}).join('') || `<div class="card"><p>No ${incoming ? 'received' : 'sent'} requests.</p></div>`;

		list.querySelectorAll('[data-action]').forEach((button) => {
			button.addEventListener('click', async () => {
				const action = button.dataset.action;
				if (action === 'report') {
					const reason = prompt('Why are you reporting this user?');
					if (!reason?.trim()) return;
					button.disabled = true;
					try {
						await post(`/safety/${button.dataset.userId}/report`, { reason: reason.trim() });
						button.textContent = 'Reported';
					} catch (error) {
						if (errorBanner) errorBanner.textContent = error.message;
						button.disabled = false;
					}
					return;
				}
				if (action === 'block') {
					if (!confirm('Block this user? Existing requests with them will be hidden.')) return;
					button.disabled = true;
					try {
						await post(`/safety/${button.dataset.userId}/block`, {});
						await loadRequests();
					} catch (error) {
						if (errorBanner) errorBanner.textContent = error.message;
						button.disabled = false;
					}
					return;
				}
				button.disabled = true;
				try {
					await put(`/requests/${button.dataset.id}/${action}`, {});
					await loadRequests();
				} catch (error) {
					if (errorBanner) errorBanner.textContent = error.message;
					button.disabled = false;
				}
			});
		});

	}

	function render() {
		renderList(receivedList, true);
		renderList(sentList, false);

		const receivedCount = requests.filter((request) => String(request.addressee_id) === String(currentUser.id)).length;
		const sentCount = requests.filter((request) => String(request.requester_id) === String(currentUser.id)).length;
		const receivedBadge = document.getElementById('received-count-badge');
		const sentBadge = document.getElementById('sent-count-badge');

		if (receivedBadge) receivedBadge.textContent = receivedCount ? String(receivedCount) : '';
		if (sentBadge) sentBadge.textContent = sentCount ? String(sentCount) : '';
	}

	async function loadRequests() {
		if (errorBanner) errorBanner.textContent = '';

		try {
			if (!currentUser?.id) throw new Error('Please sign in again to view requests.');
			requests = await get('/requests');
			render();
		} catch (error) {
			if (errorBanner) errorBanner.textContent = error.message;
			if (receivedList) receivedList.innerHTML = '';
			if (sentList) sentList.innerHTML = '';
		}
	}

	tabs.forEach((tab) => {
		tab.addEventListener('click', () => setActiveTab(tab.dataset.tab));
	});

	statusFilter?.addEventListener('change', render);
	refreshButton?.addEventListener('click', loadRequests);

	await loadRequests();
}
