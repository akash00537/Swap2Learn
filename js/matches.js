import { escapeHtml, get, post } from './api.js';

export async function initMatchPage() {
	const grid = document.getElementById('match-grid');
	if (!grid) return;

	const exchangeFilter = document.getElementById('filter-exchange');
	const scoreFilter = document.getElementById('filter-min-score');
	const availabilityFilter = document.getElementById('filter-avail');
	const refreshButton = document.getElementById('refresh-btn');
	const countLabel = document.getElementById('match-count');
	const loadMoreButton = document.getElementById('load-more-matches');
	let matches = [];
	let currentPage = 1;
	let hasMore = false;

	function render() {
		const exchange = exchangeFilter?.value || '';
		const minimumScore = Number(scoreFilter?.value || 0);
		const wantsAvailability = availabilityFilter?.value === 'has_avail';
		const visibleMatches = matches.filter((match) => {
			const score = Number(match.score || 0);
			const hasAvailability = Boolean(match.has_availability || match.availability_count);
			return (!exchange || match.exchange_type === exchange)
				&& score >= minimumScore
				&& (!wantsAvailability || hasAvailability);
		});

		if (countLabel) {
			countLabel.textContent = `${visibleMatches.length} connection${visibleMatches.length === 1 ? '' : 's'} found`;
			countLabel.style.display = 'block';
		}

		grid.innerHTML = visibleMatches.length
			? visibleMatches.map((match) => `<div class="card match-card">
					<h3>${escapeHtml(match.full_name || match.username)}</h3>
					<p>${escapeHtml(match.university || 'Swap2Learn community member')}</p>
					<strong>${match.score}% compatibility</strong>
					<p>${escapeHtml((match.exchange_type || 'Skill exchange').replaceAll('_', ' '))}</p>
					${match.offered_skill_name ? `<p>Can teach: ${escapeHtml(match.offered_skill_name)} · ${escapeHtml(match.offered_skill_level)} <small class="skill-trust-label">Self-reported</small></p>` : ''}
					${match.wanted_skill_name ? `<p>Wants to learn: ${escapeHtml(match.wanted_skill_name)} · ${escapeHtml(match.wanted_skill_level)}</p>` : ''}
					<div class="match-card-actions">
						<button data-action="connect" data-id="${match.id}" data-offered="${match.offered_skill_id || ''}" data-wanted="${match.wanted_skill_id || ''}">Connect</button>
						<button class="btn-secondary" data-action="report" data-id="${match.id}">Report</button>
						<button class="btn-secondary" data-action="block" data-id="${match.id}">Block</button>
					</div>
				</div>`).join('')
			: '<div class="card"><p>No matches fit these filters yet. Try widening your search.</p></div>';
		if (loadMoreButton) loadMoreButton.hidden = !hasMore;

		grid.querySelectorAll('button[data-action="connect"]').forEach((button) => {
			button.addEventListener('click', async () => {
				button.disabled = true;
				try {
					await post('/matches/request', {
						addressee_id: button.dataset.id,
						offered_skill_id: button.dataset.offered || null,
						wanted_skill_id: button.dataset.wanted || null
					});
					button.textContent = 'Request sent';
				} catch (error) {
					button.disabled = false;
					alert(error.message);
				}
			});
		});

		grid.querySelectorAll('button[data-action="report"]').forEach((button) => {
			button.addEventListener('click', async () => {
				const reason = prompt('Why are you reporting this user?');
				if (!reason?.trim()) return;
				button.disabled = true;
				try {
					await post(`/safety/${button.dataset.id}/report`, { reason: reason.trim() });
					button.textContent = 'Reported';
				} catch (error) {
					button.disabled = false;
					alert(error.message);
				}
			});
		});

		grid.querySelectorAll('button[data-action="block"]').forEach((button) => {
			button.addEventListener('click', async () => {
				if (!confirm('Block this user? They will no longer appear in your matches.')) return;
				button.disabled = true;
				try {
					await post(`/safety/${button.dataset.id}/block`, {});
					matches = matches.filter((match) => String(match.id) !== button.dataset.id);
					render();
				} catch (error) {
					button.disabled = false;
					alert(error.message);
				}
			});
		});
	}

	async function loadMatches(page = 1, append = false) {
		if (!append) grid.innerHTML = '<div class="match-card-skeleton"></div><div class="match-card-skeleton"></div>';
		if (loadMoreButton) loadMoreButton.disabled = true;
		try {
			const data = await get(`/matches?page=${page}&limit=20`);
			const pageResults = Array.isArray(data) ? data : (data.results || []);
			matches = append ? [...matches, ...pageResults] : pageResults;
			currentPage = Number(data.page || page);
			hasMore = Boolean(data.hasMore);
			render();
		} catch (error) {
			grid.innerHTML = `<div class="card"><p>${error.message}</p></div>`;
			if (countLabel) countLabel.style.display = 'none';
		} finally {
			if (loadMoreButton) loadMoreButton.disabled = false;
		}
	}

	[exchangeFilter, scoreFilter, availabilityFilter].forEach((filter) => {
		filter?.addEventListener('change', render);
	});
	refreshButton?.addEventListener('click', loadMatches);
	loadMoreButton?.addEventListener('click', () => {
		if (hasMore) loadMatches(currentPage + 1, true);
	});
	await loadMatches();
}
