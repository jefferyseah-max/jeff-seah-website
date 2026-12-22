(() => {
  const video = document.querySelector('[data-guide-video]');
  const outside = document.querySelector('[data-track-target="video-external"]');
  const notice = document.querySelector('[data-playback-note]');
  if (!video || !outside || !notice) return;

  let pending = null;
  let attempt = 0;
  function unavailable() {
    pending = null;
    notice.textContent = 'If this video won’t play, choose Open in Publitio to watch in another player.';
    if (document.activeElement === video) outside.focus();
  }
  function seek() {
    if (pending === null || video.readyState < 1) return;
    const time = pending;
    pending = null;
    try {
      video.currentTime = time;
    } catch {
      video.pause();
      unavailable();
    }
  }
  video.addEventListener('loadedmetadata', seek);
  video.addEventListener('playing', () => { notice.textContent = ''; });
  video.addEventListener('error', unavailable);
  if (video.error) unavailable();

  for (const link of document.querySelectorAll('.app-options [data-start]')) {
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
      event.preventDefault();
      const id = ++attempt;
      if (video.error || video.networkState === 3) {
        unavailable();
        outside.focus();
        return;
      }
      notice.textContent = '';
      video.focus({preventScroll: true});
      video.scrollIntoView({block: 'center'});
      pending = Number(link.dataset.start);
      const play = video.play();
      seek();
      play?.catch(error => {
        if (attempt !== id || error.name === 'AbortError') return;
        if (error.name === 'NotAllowedError') notice.textContent = 'Press Play to start this chapter.';
        else unavailable();
      });
    });
  }
})();
