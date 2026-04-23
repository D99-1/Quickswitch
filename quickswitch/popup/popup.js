const AVATAR_COLORS = [
  { bg: '#FAEEDA', text: '#633806' },
  { bg: '#FAECE7', text: '#4A1B0C' },
  { bg: '#E1F5EE', text: '#04342C' },
  { bg: '#EEEDFE', text: '#26215C' },
  { bg: '#E6F1FB', text: '#042C53' },
  { bg: '#EAF3DE', text: '#173404' },
];

let currentSiteId = null;
let sites = [];

async function init() {
  const hasPermission = await checkPermissions();
  if (!hasPermission) return;

  await loadSites();
  const activeTab = await getActiveTab();
  const detectedSite = detectSite(activeTab.url);

  if (detectedSite) {
    currentSiteId = detectedSite.id;
  } else {
    currentSiteId = sites[0].id; // Default to first site if none detected
    showNotSupported(true);
  }

  renderUI();
  setupEventListeners();
}

async function loadSites() {
  try {
    const indexResponse = await fetch(chrome.runtime.getURL('sites/index.json'));
    const siteIds = await indexResponse.json();
    for (const id of siteIds) {
      const response = await fetch(chrome.runtime.getURL(`sites/${id}.json`));
      const config = await response.json();
      sites.push(config);
    }
  } catch (e) {
    console.error("Failed to load sites:", e);
    // Fallback if index.json is missing or fails
    const siteIds = ['claude', 'chatgpt', 'gemini', 'perplexity'];
    for (const id of siteIds) {
      const response = await fetch(chrome.runtime.getURL(`sites/${id}.json`));
      const config = await response.json();
      sites.push(config);
    }
  }
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function detectSite(url) {
  if (!url) return null;
  return sites.find(site => site.domains.some(domain => url.includes(domain)));
}

async function renderUI() {
  const currentSite = sites.find(s => s.id === currentSiteId);
  document.getElementById('display-domain').textContent = currentSite.domain;

  renderSiteRail();
  renderSiteDropdown();
  await renderProfiles();
}

function renderSiteRail() {
  const rail = document.getElementById('site-rail');
  rail.innerHTML = '';

  sites.forEach(site => {
    const pill = document.createElement('div');
    pill.className = `site-pill ${site.id === currentSiteId ? 'active' : ''}`;
    pill.innerHTML = `<span>${getShortName(site.id)}</span>`;
    pill.onclick = () => {
      currentSiteId = site.id;
      showNotSupported(false);
      renderUI();
    };
    rail.appendChild(pill);
  });

  // Catalog Icon
  const catalog = document.createElement('div');
  catalog.className = 'site-pill';
  catalog.innerHTML = '<span class="material-symbols-outlined" style="font-size: 20px;">grid_view</span>';
  rail.appendChild(catalog);
}

function getShortName(id) {
  const names = {
    'claude': 'CL',
    'chatgpt': 'GPT',
    'gemini': 'GEM',
    'perplexity': 'PPX'
  };
  return names[id] || id.substring(0, 3).toUpperCase();
}

function renderSiteDropdown() {
  const dropdown = document.getElementById('site-dropdown');
  dropdown.innerHTML = '';
  sites.forEach(site => {
    const item = document.createElement('div');
    item.className = 'dropdown-item';
    item.textContent = site.domain;
    item.onclick = (e) => {
      e.stopPropagation();
      currentSiteId = site.id;
      dropdown.classList.remove('show');
      renderUI();
    };
    dropdown.appendChild(item);
  });
}

async function renderProfiles() {
  const profiles = await chrome.runtime.sendMessage({ action: 'getSavedProfiles', siteId: currentSiteId });
  const activeProfileId = await chrome.runtime.sendMessage({ action: 'getActiveProfileId', siteId: currentSiteId });

  const activeContainer = document.getElementById('active-profile-container');
  const savedList = document.getElementById('saved-profiles-list');

  activeContainer.innerHTML = '';
  savedList.innerHTML = '';

  const activeProfile = profiles.find(p => p.id === activeProfileId);
  const savedProfiles = profiles.filter(p => p.id !== activeProfileId);

  if (activeProfile) {
    activeContainer.appendChild(createProfileCard(activeProfile, true));
  } else {
    activeContainer.innerHTML = '<div class="empty-state">No active session detected</div>';
  }

  if (savedProfiles.length > 0) {
    savedProfiles.forEach(profile => {
      savedList.appendChild(createProfileCard(profile, false));
    });
  } else {
    savedList.innerHTML = '<div class="empty-state">No saved accounts</div>';
  }
}

function createProfileCard(profile, isActive) {
  const card = document.createElement('div');
  card.className = `card ${isActive ? '' : 'muted'}`;

  card.innerHTML = `
    <div class="profile-info">
      <div class="avatar" style="background-color: ${profile.avatarColor}; color: ${profile.avatarTextColor}">
        ${profile.avatarInitial}
      </div>
      <div class="profile-details">
        <span class="profile-name">${profile.name}</span>
        <span class="profile-email">${profile.email || ''}</span>
      </div>
    </div>
    ${isActive ? '<div class="active-dot"></div>' : '<span class="material-symbols-outlined chevron-right">chevron_right</span>'}
  `;

  card.onclick = async () => {
    if (!isActive) {
      await chrome.runtime.sendMessage({
        action: 'restoreSession',
        siteId: currentSiteId,
        sessionData: { ...profile.sessionData, profileId: profile.id }
      });
      window.close();
    }
  };

  return card;
}

function setupEventListeners() {
  document.getElementById('current-site-badge').onclick = (e) => {
    e.stopPropagation();
    document.getElementById('site-dropdown').classList.toggle('show');
  };

  window.onclick = () => {
    document.getElementById('site-dropdown').classList.remove('show');
  };

  document.getElementById('add-account-btn').onclick = async () => {
    document.getElementById('add-account-btn').classList.add('hidden');
    document.getElementById('add-profile-form').classList.remove('hidden');

    // Try to auto-detect email/name
    const detected = await detectUserInfo();
    if (detected) {
      document.getElementById('new-profile-name').value = detected.name || '';
      document.getElementById('new-profile-email').value = detected.email || '';
    }
  };

  document.getElementById('cancel-add-btn').onclick = () => {
    document.getElementById('add-account-btn').classList.remove('hidden');
    document.getElementById('add-profile-form').classList.add('hidden');
  };

  document.getElementById('save-profile-btn').onclick = async () => {
    const name = document.getElementById('new-profile-name').value;
    const email = document.getElementById('new-profile-email').value;

    if (!name) {
      alert('Please enter a profile name');
      return;
    }

    const sessionData = await chrome.runtime.sendMessage({ action: 'captureSession', siteId: currentSiteId });
    const profiles = await chrome.runtime.sendMessage({ action: 'getSavedProfiles', siteId: currentSiteId });

    const colorIndex = profiles.length % AVATAR_COLORS.length;
    const color = AVATAR_COLORS[colorIndex];

    const profile = {
      id: crypto.randomUUID(),
      name,
      email,
      avatarColor: color.bg,
      avatarTextColor: color.text,
      avatarInitial: name.charAt(0).toUpperCase(),
      sessionData,
      savedAt: Date.now()
    };

    await chrome.runtime.sendMessage({ action: 'saveProfile', siteId: currentSiteId, profile });

    document.getElementById('add-account-btn').classList.remove('hidden');
    document.getElementById('add-profile-form').classList.add('hidden');
    document.getElementById('new-profile-name').value = '';
    document.getElementById('new-profile-email').value = '';

    renderProfiles();
  };
}

async function detectUserInfo() {
  const activeTab = await getActiveTab();
  const currentSite = sites.find(s => s.id === currentSiteId);

  if (!activeTab || !activeTab.url || !currentSite.domains.some(d => activeTab.url.includes(d))) {
    return null;
  }

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: activeTab.id },
      func: () => {
        const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;

        const selectors = [
          '[data-testid="user-email"]',
          '[aria-label*="account"]',
          'header',
          'nav'
        ];

        let detectedEmail = null;
        let detectedName = null;

        for (const selector of selectors) {
          const el = document.querySelector(selector);
          if (el) {
            const text = el.innerText || el.getAttribute('aria-label') || '';
            const match = text.match(emailRegex);
            if (match) {
              detectedEmail = match[0];
              break;
            }
          }
        }

        if (!detectedEmail) {
            const match = document.body.innerText.match(emailRegex);
            if (match) detectedEmail = match[0];
        }

        // Try to get name from user menu or similar
        const userMenu = document.querySelector('[data-testid="user-menu"], [aria-label*="account"]');
        if (userMenu) {
            detectedName = userMenu.innerText.split('\n')[0];
        }

        return { email: detectedEmail, name: detectedName };
      }
    });

    return results[0]?.result;
  } catch (e) {
    console.error("Failed to detect user info:", e);
    return null;
  }
}

async function checkPermissions() {
  const permissions = await chrome.permissions.contains({
    permissions: ['cookies']
  });

  if (!permissions) {
    const errorEl = document.getElementById('error-message');
    errorEl.innerHTML = 'QuickSwitch needs cookie access to work. <a href="#" id="request-permission">Click here to enable it.</a>';
    errorEl.classList.remove('hidden');
    document.getElementById('active-section').classList.add('hidden');
    document.getElementById('saved-section').classList.add('hidden');
    document.querySelector('.divider').classList.add('hidden');

    document.getElementById('request-permission').onclick = async (e) => {
      e.preventDefault();
      const granted = await chrome.permissions.request({
        permissions: ['cookies']
      });
      if (granted) {
        errorEl.classList.add('hidden');
        init();
      }
    };
    return false;
  }
  return true;
}

function showNotSupported(show) {
  if (show) {
    document.getElementById('active-section').classList.add('hidden');
    document.getElementById('saved-section').classList.add('hidden');
    document.querySelector('.divider').classList.add('hidden');
    document.getElementById('not-supported').classList.remove('hidden');
  } else {
    document.getElementById('active-section').classList.remove('hidden');
    document.getElementById('saved-section').classList.remove('hidden');
    document.querySelector('.divider').classList.remove('hidden');
    document.getElementById('not-supported').classList.add('hidden');
  }
}

init();
