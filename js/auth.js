import { get, post, persistAuthSession } from './api.js';

const userKey = 'currentUser';

export function currentUser() {
	try {
		return JSON.parse(localStorage.getItem(userKey) || 'null');
	} catch {
		return null;
	}
}

export function requireAuth() {
	const user = currentUser();
	if (!user) {
		location.href = 'login.html';
		return null;
	}
	return user;
}

function msg(element, text) {
	if (element) {
		element.textContent = text;
		element.style.display = 'block';
	}
}

export function initRegisterPage() {
	const form = document.getElementById('register-form');
	if (!form) return;
	const verifyForm = document.getElementById('register-verify-form');
	const error = document.querySelector('.error-message');
	const codeInput = document.getElementById('reg-code');
	const status = document.getElementById('verification-status');
	const captchaInput = document.getElementById('captcha-token');
	let signupConfig;
	let captchaWidgetId;
	const setupPromise = get('/auth/signup-config').then(async (config) => {
		signupConfig = config;
		if (!config.emailVerificationAvailable) {
			msg(error, 'Email verification is not configured on the server. Please contact support.');
		}
		if (!config.captchaRequired) return;

		await new Promise((resolve, reject) => {
			const script = document.createElement('script');
			script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
			script.async = true;
			script.defer = true;
			script.onload = resolve;
			script.onerror = () => reject(new Error('Could not load CAPTCHA. Refresh and try again.'));
			document.head.appendChild(script);
		});
		captchaWidgetId = window.turnstile.render('#turnstile-widget', {
			sitekey: config.captchaSiteKey,
			callback: (token) => { captchaInput.value = token; },
			expiredCallback: () => { captchaInput.value = ''; },
			errorCallback: () => { captchaInput.value = ''; }
		});
	}).catch((requestError) => {
		msg(error, requestError.message);
	});
	const signupData = () => ({
		full_name: document.getElementById('reg-full-name').value.trim(),
		email: document.getElementById('reg-email').value.trim(),
		username: document.getElementById('reg-username').value.trim(),
		password: document.getElementById('reg-password').value,
		captcha_token: captchaInput.value
	});
	const requestCode = async (button) => {
		await setupPromise;
		if (!signupConfig) return;
		if (!signupConfig.emailVerificationAvailable) {
			msg(error, 'Email verification is not configured on the server. Please contact support.');
			return;
		}
		const data = signupData();
		if (signupConfig.captchaRequired && !data.captcha_token) {
			msg(error, 'Complete the CAPTCHA and try again');
			return;
		}
		if (data.password !== document.getElementById('reg-confirm').value) {
			msg(error, 'Passwords do not match');
			return;
		}

		button.disabled = true;
		if (error) error.textContent = '';
		try {
			const registration = await post('/auth/register', data);
			document.getElementById('verification-email').textContent = data.email;
			form.hidden = true;
			verifyForm.hidden = false;
			if (status) {
				status.textContent = registration.development_code
					? `Local development code: ${registration.development_code}`
					: 'Email verification code sent.';
			}
			if (signupConfig.captchaRequired && captchaWidgetId !== undefined) {
				window.turnstile.reset(captchaWidgetId);
				captchaInput.value = '';
			}
			button.disabled = false;
			codeInput.focus();
		} catch (requestError) {
			msg(error, requestError.message);
			button.disabled = false;
		}
	};

	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		await requestCode(document.getElementById('register-btn'));
	});

	verifyForm.addEventListener('submit', async (event) => {
		event.preventDefault();
		const button = document.getElementById('verify-email-btn');
		button.disabled = true;
		if (error) error.textContent = '';
		if (status) status.textContent = '';
		try {
			const data = await post('/auth/register/verify', {
				email: signupData().email,
				code: codeInput.value.trim()
			});
			persistAuthSession({ token: data.token, user: data.user });
			location.href = 'profile.html';
		} catch (requestError) {
			msg(error, requestError.message);
			button.disabled = false;
			codeInput.focus();
		}
	});

	document.getElementById('resend-code-btn').addEventListener('click', async (event) => {
		const button = event.currentTarget;
		button.disabled = true;
		if (status) status.textContent = '';
		await requestCode(button);
	});

	document.getElementById('change-signup-btn').addEventListener('click', () => {
		verifyForm.hidden = true;
		form.hidden = false;
		codeInput.value = '';
		document.getElementById('register-btn').disabled = false;
	});
}

export function initLoginPage() {
	const form = document.getElementById('login-form');
	if (!form) return;

	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		const button = document.getElementById('login-btn');
		const error = document.querySelector('.error-message');
		button.disabled = true;
		if (error) error.textContent = '';

		try {
			const data = await post('/auth/login', {
				email: document.getElementById('login-email').value,
				password: document.getElementById('login-password').value
			});
			persistAuthSession({ token: data.token, user: data.user });
			location.href = 'profile.html';
		} catch (requestError) {
			msg(error, requestError.message);
			button.disabled = false;
		}
	});
}

export function logout() {
	localStorage.removeItem('accessToken');
	localStorage.removeItem('token');
	localStorage.removeItem(userKey);
	location.href = 'index.html';
}

export function initNavbar() {
	const navbar = document.querySelector('.navbar');
	const user = currentUser();
	document.querySelectorAll('#nav-register,#nav-login').forEach((item) => {
		item.style.display = user ? 'none' : '';
	});
	const profile = document.getElementById('nav-profile');
	const logoutItem = document.getElementById('nav-logout');
	if (profile) profile.style.display = user ? '' : 'none';
	if (logoutItem) {
		logoutItem.style.display = user ? '' : 'none';
		document.getElementById('logout-link')?.addEventListener('click', (event) => {
			event.preventDefault();
			logout();
		});
	}

	if (navbar && !navbar.querySelector('.navbar-toggle')) {
		const links = navbar.querySelector('ul');
		if (!links) return;

		links.id = links.id || 'site-navigation';
		const toggle = document.createElement('button');
		toggle.className = 'navbar-toggle';
		toggle.type = 'button';
		toggle.textContent = '☰ Menu';
		toggle.setAttribute('aria-controls', links.id);
		toggle.setAttribute('aria-expanded', 'false');
		toggle.setAttribute('aria-label', 'Open navigation menu');
		navbar.insertBefore(toggle, links);

		const closeMenu = () => {
			navbar.classList.remove('is-open');
			toggle.setAttribute('aria-expanded', 'false');
			toggle.setAttribute('aria-label', 'Open navigation menu');
			toggle.textContent = '☰ Menu';
		};

		toggle.addEventListener('click', () => {
			const isOpen = navbar.classList.toggle('is-open');
			toggle.setAttribute('aria-expanded', String(isOpen));
			toggle.setAttribute('aria-label', isOpen ? 'Close navigation menu' : 'Open navigation menu');
			toggle.textContent = isOpen ? '✕ Close' : '☰ Menu';
		});
		links.addEventListener('click', (event) => {
			if (event.target.closest('a')) closeMenu();
		});
		document.addEventListener('keydown', (event) => {
			if (event.key === 'Escape') closeMenu();
		});
		document.addEventListener('click', (event) => {
			if (!navbar.contains(event.target)) closeMenu();
		});
	}
}
