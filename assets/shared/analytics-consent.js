'use strict';

(() => {
    const STORAGE_KEY = 'shroudforge-analytics-consent';
    const CONTAINER_ID = 'GTM-NH4645KB';
    let loadRequested = false;

    const banner = document.createElement('aside');
    banner.className = 'consent-banner';
    banner.hidden = true;
    banner.setAttribute('aria-labelledby', 'consent-title');

    const content = document.createElement('div');
    content.className = 'consent-content';
    const heading = document.createElement('h2');
    heading.id = 'consent-title';
    heading.textContent = 'Optional analytics';
    const message = document.createElement('p');
    message.textContent = 'If you opt in, Google Tag Manager may collect site usage information as configured in its container. Your choice is saved in this browser. You can change it anytime in Privacy settings.';
    const status = document.createElement('p');
    status.className = 'consent-status';
    status.setAttribute('role', 'status');
    const privacyLink = document.createElement('a');
    privacyLink.href = 'privacy.html';
    privacyLink.textContent = 'Read the privacy policy';
    content.append(heading, message, status, privacyLink);

    const actions = document.createElement('div');
    actions.className = 'consent-actions';
    const accept = document.createElement('button');
    accept.type = 'button';
    accept.textContent = 'Accept analytics';
    const reject = document.createElement('button');
    reject.type = 'button';
    reject.className = 'consent-reject';
    reject.textContent = 'Reject analytics';
    actions.append(accept, reject);
    banner.append(content, actions);
    document.body.append(banner);

    function updateGoogleConsent(granted) {
        if (typeof window.gtag === 'function') {
            window.gtag('consent', 'update', {
                analytics_storage: granted ? 'granted' : 'denied'
            });
        }
    }

    function loadTagManager() {
        if (loadRequested) return;
        loadRequested = true;

        window.dataLayer = window.dataLayer || [];
        window.gtag = function gtag() {
            window.dataLayer.push(arguments);
        };
        window.gtag('consent', 'default', { analytics_storage: 'denied' });
        window.gtag('consent', 'update', { analytics_storage: 'granted' });
        window.gtag('js', new Date());
        window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });

        const script = document.createElement('script');
        script.async = true;
        script.src = `https://www.googletagmanager.com/gtm.js?id=${CONTAINER_ID}`;
        script.onerror = () => {
            loadRequested = false;
            updateGoogleConsent(false);
            status.textContent = 'Google Tag Manager could not be loaded. The tools remain available.';
            banner.hidden = false;
        };
        document.head.append(script);
    }

    function saveChoice(choice) {
        try {
            window.localStorage.setItem(STORAGE_KEY, choice);
            status.textContent = '';
        } catch {
            status.textContent = 'This browser could not save your choice. You may be asked again next time.';
        }

        banner.hidden = true;
        if (choice === 'accepted') loadTagManager();
        else updateGoogleConsent(false);
    }

    accept.addEventListener('click', () => saveChoice('accepted'));
    reject.addEventListener('click', () => saveChoice('rejected'));

    for (const button of document.querySelectorAll('.privacy-settings')) {
        button.addEventListener('click', () => {
            banner.hidden = false;
            accept.focus();
        });
    }

    let savedChoice;
    try {
        savedChoice = window.localStorage.getItem(STORAGE_KEY);
    } catch {
        status.textContent = 'This browser could not remember your choice. You may be asked again next time.';
    }

    if (savedChoice === 'accepted') loadTagManager();
    else if (savedChoice !== 'rejected') banner.hidden = false;
})();
