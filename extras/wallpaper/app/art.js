/* ES5 art renderer. Full catalog; local study art and on-demand Reframed images. */
'use strict';
var artTimer = 0;
var artLabelTimer = 0;
var artGeneration = 0;
var artItems = [];
var artIndex = -1;
var artParams = {};
var artActive = false;
var artLoaded = false;
var artFailures = 0;
var artImageTimer = 0;
var artFallbackItems = [];
var artOfflineFallback = false;
function artStop() {
  artBrowserStop();
  artGeneration++;
  artActive = false;
  artLoaded = false;
  clearTimeout(artTimer);
  clearTimeout(artLabelTimer);
  clearTimeout(artImageTimer);
  document.getElementById('art-stage').style.display = 'none';
}
function artAdvance() {
  if (!artActive || document.hidden || leaving) return;
  if (!artItems.length || artFailures >= Math.min(artItems.length, 4)) {
    notice.textContent = 'Artwork could not load. Returning to Luma…';
    artTimer = setTimeout(leave, 2500);
    return;
  }
  var next =
    artIndex < 0 && artParams.shuffle
      ? Math.floor(Math.random() * artItems.length)
      : artParams.shuffle && artItems.length > 1
        ? (artIndex + 1 + Math.floor(Math.random() * (artItems.length - 1))) % artItems.length
        : (artIndex + 1) % artItems.length;
  var item = artItems[next];
  var generation = ++artGeneration;
  var preload = new Image();
  preload.onload = function () {
    if (!artActive || generation !== artGeneration || document.hidden || leaving) return;
    clearTimeout(artImageTimer);
    artFailures = 0;
    artIndex = next;
    artLoaded = true;
    var image = document.getElementById('art-image');
    var matte = artParams.matte && Math.abs(preload.width / preload.height - 16 / 9) > 0.05;
    var stage = document.getElementById('art-stage');
    stage.className = matte ? 'art-matte' : '';
    image.src = item.image;
    document.getElementById('art-title').textContent = item.title;
    document.getElementById('art-artist').textContent =
      item.artist + (item.date ? ' · ' + item.date : '');
    document.getElementById('art-note').textContent = item.note || '';
    document.getElementById('art-source').textContent =
      item.collection === 'reframed'
        ? 'Reframed Gallery'
        : item.collection === 'influential100'
          ? '100 Influential Paintings · ' + item.order + '/100'
          : 'Modern Mix';
    var caption = document.getElementById('art-caption');
    caption.style.display = artParams.labels ? 'block' : 'none';
    clearTimeout(artLabelTimer);
    artLabelTimer = setTimeout(function () {
      caption.style.display = 'none';
    }, 18000);
    notice.textContent = '';
    clearTimeout(artTimer);
    artTimer = setTimeout(artAdvance, artParams.interval * 1000);
  };
  preload.onerror = function () {
    if (!artActive || generation !== artGeneration) return;
    clearTimeout(artImageTimer);
    artGeneration++;
    artIndex = next;
    artFailures++;
    if (artFailures >= 2 && !artOfflineFallback && artFallbackItems.length) {
      artItems = artFallbackItems.slice();
      artIndex = -1;
      artFailures = 0;
      artOfflineFallback = true;
    }
    artTimer = setTimeout(artAdvance, 200);
  };
  clearTimeout(artImageTimer);
  artImageTimer = setTimeout(function () {
    preload.onerror();
  }, 8000);
  preload.src = item.image;
}
function artStart(params) {
  artStop();
  artParams = {
    collection: params.collection || 'reframed',
    interval: Math.max(30, Math.min(600, Number(params.interval) || 120)),
    labels: params.labels !== false,
    matte: params.matte !== false,
    shuffle: params.shuffle !== false
  };
  artActive = true;
  artIndex = -1;
  artFailures = 0;
  artOfflineFallback = false;
  video.pause();
  video.removeAttribute('src');
  video.load();
  video.style.display = 'none';
  document.getElementById('art-stage').style.display = 'block';
  notice.textContent = 'Loading art…';
  var generation = artGeneration;
  var request = new XMLHttpRequest();
  request.open('GET', 'art/catalog.json', true);
  request.onload = function () {
    if (!artActive || generation !== artGeneration || leaving) return;
    try {
      var catalog = JSON.parse(request.responseText);
      artFallbackItems = catalog.filter(function (item) {
        return item.image.indexOf('art/') === 0;
      });
      var preferredFallback = artFallbackItems.filter(function (item) {
        return artParams.collection === 'all' || item.collection === artParams.collection;
      });
      if (preferredFallback.length) artFallbackItems = preferredFallback;
      if (params.browse) {
        notice.textContent = '';
        artBrowserInit(catalog);
        return;
      }
      var selection = artRead('luma-art-selection-v1', []);
      artItems = catalog.filter(function (item) {
        if (artParams.collection === 'reframed' && selection.length)
          return selection.indexOf(item.id) !== -1;
        return artParams.collection === 'all' || item.collection === artParams.collection;
      });
      artAdvance();
    } catch (error) {
      void error;
      notice.textContent = 'Art catalog unavailable';
      artTimer = setTimeout(leave, 2500);
    }
  };
  request.onerror = function () {
    if (artActive) {
      notice.textContent = 'Art catalog unavailable';
      artTimer = setTimeout(leave, 2500);
    }
  };
  request.send();
}
window.artState = function () {
  var item = artItems[artIndex];
  return {
    active: artActive,
    loaded: artLoaded,
    collection: artParams.collection,
    index: artIndex,
    count: artItems.length,
    title: item && item.title,
    labels: artParams.labels,
    matte: artParams.matte,
    interval: artParams.interval,
    captionVisible: document.getElementById('art-caption').style.display !== 'none'
  };
};
window.artNext = artAdvance;

window.artStart = artStart;
window.artStop = artStop;
