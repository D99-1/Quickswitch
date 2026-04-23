// background.js

async function loadSiteConfig(siteId) {
  const url = chrome.runtime.getURL(`sites/${siteId}.json`);
  const response = await fetch(url);
  return await response.json();
}

function getCookieUrl(cookie) {
  const domain = cookie.domain.startsWith('.') ? cookie.domain.substring(1) : cookie.domain;
  return `https://${domain}${cookie.path}`;
}

async function captureSession(siteId) {
  const config = await loadSiteConfig(siteId);
  const sessionData = {
    cookies: [],
    localStorage: {}
  };

  for (const domain of config.domains) {
    let cookies = await chrome.cookies.getAll({ domain });
    if (Array.isArray(config.capture.cookies)) {
      cookies = cookies.filter(c => config.capture.cookies.includes(c.name));
    }
    sessionData.cookies.push(...cookies);
  }

  if (config.capture.localStorage && config.capture.localStorage.length > 0) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url && config.domains.some(d => tab.url.includes(d))) {
      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: (keys) => {
            const data = {};
            keys.forEach(key => {
              data[key] = localStorage.getItem(key);
            });
            return data;
          },
          args: [config.capture.localStorage]
        });
        if (results && results[0]) {
          sessionData.localStorage = results[0].result;
        }
      } catch (e) {
        console.error("Failed to capture localStorage:", e);
      }
    }
  }

  return sessionData;
}

async function restoreSession(siteId, sessionData) {
  const config = await loadSiteConfig(siteId);

  // Clear existing cookies first
  await clearSession(siteId);

  // Restore cookies
  for (const cookie of sessionData.cookies) {
    const url = getCookieUrl(cookie);
    const details = {
      url: url,
      name: cookie.name,
      value: cookie.value,
      domain: cookie.domain,
      path: cookie.path,
      secure: cookie.secure,
      httpOnly: cookie.httpOnly,
      expirationDate: cookie.expirationDate,
      storeId: cookie.storeId
    };

    if (cookie.sameSite === "no_restriction") {
      details.sameSite = "no_restriction";
    } else if (cookie.sameSite) {
      details.sameSite = cookie.sameSite;
    }

    try {
      await chrome.cookies.set(details);
    } catch (e) {
      console.error(`Failed to restore cookie ${cookie.name}:`, e);
    }
  }

  // Restore localStorage
  if (sessionData.localStorage && Object.keys(sessionData.localStorage).length > 0) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url && config.domains.some(d => tab.url.includes(d))) {
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: (data) => {
            Object.entries(data).forEach(([key, value]) => {
              if (value === null) {
                localStorage.removeItem(key);
              } else {
                localStorage.setItem(key, value);
              }
            });
          },
          args: [sessionData.localStorage]
        });
      } catch (e) {
        console.error("Failed to restore localStorage:", e);
      }
    }
  }

  if (config.hooks && config.hooks.postRestore === "reload") {
    setTimeout(async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab) {
        chrome.tabs.reload(tab.id);
      }
    }, 300);
  }

  await chrome.storage.local.set({ [`active_${siteId}`]: sessionData.profileId });
}

async function clearSession(siteId) {
  const config = await loadSiteConfig(siteId);
  for (const domain of config.domains) {
    const cookies = await chrome.cookies.getAll({ domain });
    for (const cookie of cookies) {
      const url = getCookieUrl(cookie);
      await chrome.cookies.remove({
        url: url,
        name: cookie.name
      });
    }
  }
  await chrome.storage.local.remove(`active_${siteId}`);
}

async function getSavedProfiles(siteId) {
  const key = `profiles_${siteId}`;
  const data = await chrome.storage.local.get(key);
  return data[key] || [];
}

async function saveProfile(siteId, profile) {
  const key = `profiles_${siteId}`;
  const profiles = await getSavedProfiles(siteId);
  const index = profiles.findIndex(p => p.id === profile.id);
  if (index >= 0) {
    profiles[index] = profile;
  } else {
    profiles.push(profile);
  }
  await chrome.storage.local.set({ [key]: profiles });
}

async function deleteProfile(siteId, profileId) {
  const key = `profiles_${siteId}`;
  let profiles = await getSavedProfiles(siteId);
  profiles = profiles.filter(p => p.id !== profileId);
  await chrome.storage.local.set({ [key]: profiles });

  const activeKey = `active_${siteId}`;
  const active = await chrome.storage.local.get(activeKey);
  if (active[activeKey] === profileId) {
    await chrome.storage.local.remove(activeKey);
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const { action, siteId, sessionData, profile, profileId } = message;

  if (action === 'captureSession') {
    captureSession(siteId).then(sendResponse);
    return true;
  } else if (action === 'restoreSession') {
    restoreSession(siteId, sessionData).then(sendResponse);
    return true;
  } else if (action === 'clearSession') {
    clearSession(siteId).then(sendResponse);
    return true;
  } else if (action === 'getSavedProfiles') {
    getSavedProfiles(siteId).then(sendResponse);
    return true;
  } else if (action === 'saveProfile') {
    saveProfile(siteId, profile).then(sendResponse);
    return true;
  } else if (action === 'deleteProfile') {
    deleteProfile(siteId, profileId).then(sendResponse);
    return true;
  } else if (action === 'getActiveProfileId') {
    chrome.storage.local.get(`active_${siteId}`).then(data => {
      sendResponse(data[`active_${siteId}`] || null);
    });
    return true;
  }
});
