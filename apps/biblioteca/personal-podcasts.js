(() => {
  'use strict';
  if (new URLSearchParams(location.search).get('lang') === 'en') return;

  const panel = document.getElementById('personalPodcasts');
  const input = document.getElementById('personalPodcastFiles');
  const status = document.getElementById('personalPodcastStatus');
  const list = document.getElementById('personalPodcastList');
  const player = document.getElementById('personalPodcastPlayer');
  const podcastTab = document.getElementById('tabPodcasts');
  let active;
  let activeUrl;
  let database;
  panel.hidden = false;

  function openDatabase() {
    return database ??= new Promise((resolve, reject) => {
      const request = indexedDB.open('adrianPersonalPodcasts', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('episodes', {keyPath: 'id'});
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function access(mode, action) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('episodes', mode);
      const request = action(transaction.objectStore('episodes'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  }

  const positionKey = id => 'adrianPersonalPodcastPosition:' + id;
  function savePosition() {
    if (active && Number.isFinite(player.currentTime)) {
      try { localStorage.setItem(positionKey(active), String(player.currentTime)); } catch {}
    }
  }

  async function render() {
    const episodes = await access('readonly', store => store.getAll());
    list.replaceChildren();
    for (const episode of episodes.sort((a, b) => b.added - a.added)) {
      const row = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'cambridge-import-label';
      button.textContent = episode.title;
      button.addEventListener('click', () => {
        if (active !== episode.id) {
          window.LibraryOriginalStop?.();
          player.pause();
          savePosition();
          if (activeUrl) URL.revokeObjectURL(activeUrl);
          active = episode.id;
          activeUrl = URL.createObjectURL(episode.file);
          player.src = activeUrl;
          player.hidden = false;
        }
        player.play().catch(() => { status.textContent = 'No se ha podido reproducir este archivo.'; });
      });
      row.append(button);
      list.append(row);
    }
  }

  input.addEventListener('change', async () => {
    const files = Array.from(input.files);
    let imported = 0;
    input.disabled = true;
    try {
      for (const file of files) {
        if (!(file.type.startsWith('audio/') || /\.(mp3|m4a|wav|ogg|opus|aac|flac|webm)$/i.test(file.name)) || !file.size) continue;
        const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
        const id = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
        if (await access('readonly', store => store.get(id))) continue;
        const title = file.name.replace(/\.[^.]+$/, '').replaceAll('_', ' ');
        await access('readwrite', store => store.put({id, title, added: Date.now(), file}));
        imported++;
      }
      await render();
      status.textContent = imported ? 'Audios añadidos: ' + imported + '.' : 'No hay audios nuevos compatibles.';
    } catch {
      await render().catch(() => {});
      status.textContent = 'No se pudo completar la importación.';
    } finally {
      input.value = '';
      input.disabled = false;
    }
  });

  player.addEventListener('loadedmetadata', () => {
    try {
      const saved = Number(localStorage.getItem(positionKey(active)));
      if (saved > 0 && saved < player.duration - 3) player.currentTime = saved;
    } catch {}
  });
  player.addEventListener('pause', savePosition);
  player.addEventListener('error', () => { status.textContent = 'No se ha podido reproducir este archivo.'; });
  window.addEventListener('pagehide', savePosition);
  document.addEventListener('play', event => {
    if (event.target !== player && event.target instanceof HTMLMediaElement) player.pause();
  }, true);
  new MutationObserver(() => {
    panel.hidden = podcastTab.getAttribute('aria-selected') !== 'true';
    if (panel.hidden) player.pause();
  }).observe(podcastTab, {attributes: true, attributeFilter: ['aria-selected']});
  render().catch(() => { status.textContent = 'No se pudieron leer tus podcasts en este dispositivo.'; });
})();
