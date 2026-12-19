const CHECK_INTERVAL = 60_000;
const ACTIVATION_TIMEOUT = 15_000;

export function initPwaUpdates({ reloadBlocker, hasActiveReview }) {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const version = document.querySelector('meta[name="app-version"]')?.content;
  if (!version) return;

  const workers = navigator.serviceWorker;
  const notice = document.getElementById('pwa-update');
  const status = document.getElementById('pwa-update-status');
  const button = document.getElementById('pwa-update-button');
  const watchedWorkers = new WeakSet();
  let registration;
  let activeVersion;
  let lastCheck = -Infinity;
  let checking = false;
  let accepting = false;
  let controllerBeforeUpdate;
  let reviewApproved = false;
  let reloading = false;
  let activationTimer;

  const waitingUpdate = () => registration?.active && registration.waiting;
  const loadedVersionIsOld = () => Boolean(activeVersion && activeVersion !== version);

  const render = (message) => {
    notice.classList.toggle('hidden', !accepting && !waitingUpdate() && !loadedVersionIsOld());
    button.disabled = accepting || reloading;
    status.textContent = message || (accepting ? 'Updating…' : 'New version available');
  };

  const reportVersion = () => {
    try { workers.controller?.postMessage({ type: 'CLIENT_VERSION', version }); }
    catch { /* The replacement controller will receive the next report. */ }
  };

  const watchInstallation = () => {
    const installing = registration.installing;
    if (installing && !watchedWorkers.has(installing)) {
      watchedWorkers.add(installing);
      installing.addEventListener('statechange', () => render());
    }
    render();
  };

  const checkForUpdate = async (retry = false) => {
    if (checking || document.hidden || !navigator.onLine || (!retry && Date.now() - lastCheck < CHECK_INTERVAL)) return;
    lastCheck = Date.now();
    checking = true;
    try {
      if (!registration) {
        registration = await workers.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' });
        registration.addEventListener('updatefound', watchInstallation);
      }
      watchInstallation();
      // Register starts the first install. Explicitly check again on later launches and foregrounding.
      if (registration.active && !registration.installing) await registration.update();
    } catch { /* Keep the current build and retry on a later foreground event. */ }
    finally {
      checking = false;
      render();
    }
  };

  const finishUpdate = () => {
    if (reloading) return;
    clearTimeout(activationTimer);
    accepting = false;
    const blocker = reloadBlocker();
    if (blocker || document.hidden || (hasActiveReview() && !reviewApproved)) {
      render(blocker || 'Update ready. Tap Update to reload.');
      return;
    }
    reloading = true;
    button.disabled = true;
    window.location.reload();
  };

  button.addEventListener('click', () => {
    const waiting = waitingUpdate();
    if (accepting || reloading || (!waiting && !loadedVersionIsOld())) return;
    const blocker = reloadBlocker();
    if (blocker) {
      render(blocker);
      return;
    }
    reviewApproved = hasActiveReview();
    if (reviewApproved && !window.confirm('Updating reloads the app and ends this review session. Saved reviews are kept. Update now?')) return;
    if (!waiting) {
      finishUpdate();
      return;
    }
    accepting = true;
    controllerBeforeUpdate = workers.controller;
    render();
    try {
      waiting.postMessage({ type: 'APPLY_UPDATE' });
      activationTimer = setTimeout(() => {
        accepting = false;
        render('The update timed out. Try again.');
        reportVersion();
      }, ACTIVATION_TIMEOUT);
    } catch {
      accepting = false;
      render('Couldn’t apply the update. Try again.');
      reportVersion();
    }
  });

  workers.addEventListener('controllerchange', reportVersion);
  workers.addEventListener('message', event => {
    if (event.source !== workers.controller || event.data?.type !== 'ACTIVE_VERSION') return;
    activeVersion = event.data.version;
    if (accepting && loadedVersionIsOld() && event.source !== controllerBeforeUpdate) finishUpdate();
    else render();
  });
  const foreground = () => {
    if (document.hidden) return;
    reportVersion();
    checkForUpdate();
  };
  document.addEventListener('visibilitychange', foreground);
  window.addEventListener('pageshow', foreground);
  window.addEventListener('focus', foreground);
  window.addEventListener('online', () => checkForUpdate(true));
  foreground();
}
