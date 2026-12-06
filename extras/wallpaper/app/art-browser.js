/* TV-first browse/search, artist, collection, tag and colour navigation. ES5. */
'use strict';
var artBrowserCatalog = [];
var artBrowserVisible = false;
var artBrowserSession = false;
var artBrowserTab = 'browse';
var artBrowserFilters = {};
var artBrowserPage = 0;
var artBrowserFavorites = [];
var artBrowserResults = [];
var artBrowserSearchTimer = 0;
var artBrowserIdleTimer = 0;
function artBrowserTouch() {
  clearTimeout(artBrowserIdleTimer);
  if (artBrowserVisible)
    artBrowserIdleTimer = setTimeout(function () {
      if (artBrowserVisible && artBrowserResults.length) artBrowserPreview(artBrowserResults[0]);
    }, 120000);
}
function artRead(key, fallback) {
  try {
    var value = JSON.parse(localStorage.getItem(key)) || fallback;
    return Array.isArray(fallback)
      ? Array.isArray(value)
        ? value
            .filter(function (id) {
              return typeof id === 'string' && id.length < 150;
            })
            .slice(0, 5000)
        : fallback
      : value;
  } catch (error) {
    void error;
    return fallback;
  }
}
function artWrite(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    void error;
    return false;
  }
}
function artElement(tag, className, text) {
  var node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function artButton(label, action, className) {
  var node = artElement('button', className, label);
  node.type = 'button';
  node.setAttribute('data-art-nav', '1');
  node.addEventListener('click', action);
  return node;
}
function artBrowserStop() {
  artBrowserVisible = false;
  artBrowserSession = false;
  clearTimeout(artBrowserSearchTimer);
  clearTimeout(artBrowserIdleTimer);
  document.getElementById('art-browser').style.display = 'none';
  document.getElementById('art-browse-hint').style.display = 'none';
}
function artBrowserPreview(item) {
  artBrowserVisible = false;
  document.getElementById('art-browser').style.display = 'none';
  document.getElementById('art-stage').style.display = 'block';
  document.getElementById('art-browse-hint').style.display = 'block';
  clearTimeout(artTimer);
  clearTimeout(artLabelTimer);
  artItems = artBrowserResults.slice();
  var selected = artItems.indexOf(item);
  artIndex = selected - 1;
  artParams.shuffle = false;
  artParams.labels = true;
  artActive = true;
  artFailures = 0;
  artAdvance();
}
function artBrowserSave() {
  if (!artBrowserResults.length) return;
  if (
    artWrite(
      'luma-art-selection-v1',
      artBrowserResults.map(function (item) {
        return item.id;
      })
    )
  )
    leave();
  else document.getElementById('art-browser-summary').textContent = 'Selection could not be saved';
}
function artBrowserRender(focusGrid) {
  artBrowserTouch();
  var grid = document.getElementById('art-browser-grid');
  while (grid.firstChild) grid.removeChild(grid.firstChild);
  artBrowserFilters.favorites = artBrowserTab === 'favorites';
  var activeFilters =
    artBrowserTab === 'favorites'
      ? { favorites: true, query: artBrowserFilters.query }
      : artBrowserFilters;
  artBrowserResults = ArtModel.filter(artBrowserCatalog, activeFilters, artBrowserFavorites);
  var facetFilters = {},
    currentFacet =
      artBrowserTab === 'artists'
        ? 'artist'
        : artBrowserTab === 'collections'
          ? 'collection'
          : artBrowserTab === 'tags'
            ? 'tag'
            : 'color';
  ['artist', 'collection', 'tag', 'color'].forEach(function (key) {
    if (key !== currentFacet && artBrowserFilters[key]) facetFilters[key] = artBrowserFilters[key];
  });
  var facetCatalog = ArtModel.filter(artBrowserCatalog, facetFilters, artBrowserFavorites);
  var list =
    artBrowserTab === 'browse' || artBrowserTab === 'favorites'
      ? artBrowserResults
      : ArtModel.facet(facetCatalog, artBrowserTab);
  var searching = document.getElementById('art-browser-search').value.toLowerCase().trim();
  if (artBrowserTab !== 'browse' && artBrowserTab !== 'favorites' && searching)
    list = list.filter(function (entry) {
      return entry.name.toLowerCase().indexOf(searching) !== -1;
    });
  var works = artBrowserTab === 'browse' || artBrowserTab === 'favorites';
  var size = works ? 6 : 12;
  var pages = Math.max(1, Math.ceil(list.length / size));
  artBrowserPage = Math.max(0, Math.min(pages - 1, artBrowserPage));
  var first = null;
  list.slice(artBrowserPage * size, (artBrowserPage + 1) * size).forEach(function (entry) {
    var node;
    if (works) {
      node = artButton(
        '',
        function () {
          artBrowserPreview(entry);
        },
        'art-tile'
      );
      var image = artElement('img');
      image.src = entry.thumbnail || entry.image;
      image.alt = '';
      image.onerror = function () {
        image.style.visibility = 'hidden';
      };
      node.appendChild(image);
      node.appendChild(artElement('strong', '', entry.title));
      node.appendChild(
        artElement('span', '', entry.artist + (entry.date ? ' · ' + entry.date : ''))
      );
      if (artBrowserFavorites.indexOf(entry.id) !== -1)
        node.appendChild(artElement('i', 'art-heart', '♥'));
    } else {
      node = artButton(
        '',
        function () {
          var key =
            artBrowserTab === 'artists'
              ? 'artist'
              : artBrowserTab === 'collections'
                ? 'collection'
                : artBrowserTab === 'tags'
                  ? 'tag'
                  : 'color';
          artBrowserFilters[key] = entry.name;
          artBrowserFilters.query = '';
          document.getElementById('art-browser-search').value = '';
          artBrowserTab = 'browse';
          artBrowserPage = 0;
          artBrowserRender(true);
        },
        'art-category'
      );
      if (artBrowserTab === 'colors') {
        var swatch = artElement('div', 'art-swatch');
        var palette = {
          red: '#ab4444',
          orange: '#c98549',
          gold: '#c7ab57',
          yellow: '#ded57c',
          green: '#6b8871',
          teal: '#5c9a94',
          blue: '#6e9cb9',
          navy: '#334a6b',
          purple: '#8c76a3',
          pink: '#c895a7',
          earth: '#9b8069',
          black: '#252525',
          white: '#eee9df',
          neutral: '#b8b0a3'
        };
        swatch.style.backgroundColor = palette[entry.name.toLowerCase()] || '#8c8c8c';
        node.appendChild(swatch);
      }
      node.appendChild(artElement('strong', '', entry.name));
      node.appendChild(
        artElement('span', '', entry.count + (entry.count === 1 ? ' work' : ' works'))
      );
    }
    if (!first) first = node;
    grid.appendChild(node);
  });
  if (!list.length)
    grid.appendChild(
      artElement('div', 'art-empty', 'No matching artworks. Try clearing a filter.')
    );
  var labels = artBrowserTab === 'favorites' ? ['Favorites'] : [];
  ['artist', 'collection', 'tag', 'color'].forEach(function (key) {
    if (artBrowserTab !== 'favorites' && artBrowserFilters[key])
      labels.push(artBrowserFilters[key]);
  });
  document.getElementById('art-browser-summary').textContent = labels.length
    ? labels.join(' · ') + ' — ' + artBrowserResults.length + ' works'
    : artBrowserCatalog.length +
      ' artworks · ' +
      ArtModel.facet(artBrowserCatalog, 'artists').length +
      ' artists';
  document.getElementById('art-browser-page').textContent = artBrowserPage + 1 + ' / ' + pages;
  document.getElementById('art-browser-previous').disabled = artBrowserPage === 0;
  document.getElementById('art-browser-next').disabled = artBrowserPage === pages - 1;
  document.getElementById('art-browser-save').disabled = artBrowserResults.length === 0;
  var tabs = document.getElementById('art-browser-tabs').children;
  for (var index = 0; index < tabs.length; index++)
    tabs[index].className =
      tabs[index].getAttribute('data-tab') === artBrowserTab ? 'selected' : '';
  if (focusGrid && first) first.focus();
}
function artBrowserShow() {
  artActive = false;
  artGeneration++;
  clearTimeout(artTimer);
  clearTimeout(artLabelTimer);
  clearTimeout(artImageTimer);
  artBrowserVisible = true;
  notice.textContent = '';
  document.getElementById('art-stage').style.display = 'none';
  document.getElementById('art-browser').style.display = 'block';
  document.getElementById('art-browse-hint').style.display = 'none';
  artBrowserRender(true);
}
function artBrowserInit(catalog) {
  artBrowserCatalog = catalog;
  artBrowserFavorites = artRead('luma-art-favorites-v1', []);
  artBrowserSession = true;
  artBrowserTab = 'browse';
  artBrowserFilters = { collection: 'Reframed Gallery' };
  artBrowserPage = 0;
  var panel = document.getElementById('art-browser');
  while (panel.firstChild) panel.removeChild(panel.firstChild);
  panel.appendChild(artElement('h1', '', 'Art Gallery'));
  var summary = artElement('div', '', '');
  summary.id = 'art-browser-summary';
  panel.appendChild(summary);
  var tabs = artElement('div');
  tabs.id = 'art-browser-tabs';
  [
    ['browse', 'Browse'],
    ['artists', 'Artists'],
    ['collections', 'Collections'],
    ['tags', 'Tags'],
    ['colors', 'Colors'],
    ['favorites', 'Favorites']
  ].forEach(function (tab) {
    var button = artButton(tab[1], function () {
      artBrowserTab = tab[0];
      artBrowserPage = 0;
      artBrowserRender(true);
    });
    button.setAttribute('data-tab', tab[0]);
    tabs.appendChild(button);
  });
  panel.appendChild(tabs);
  var search = artElement('input');
  search.id = 'art-browser-search';
  search.type = 'text';
  // Merely navigating past Search must not summon LG's virtual keyboard.
  search.readOnly = true;
  search.addEventListener('click', function () {
    if (search.readOnly) {
      search.readOnly = false;
      search.blur();
      search.focus();
    }
  });
  search.placeholder = 'Search art or artists';
  search.setAttribute('data-art-nav', '1');
  search.addEventListener('input', function () {
    artBrowserTouch();
    clearTimeout(artBrowserSearchTimer);
    artBrowserSearchTimer = setTimeout(function () {
      artBrowserFilters.query = search.value;
      artBrowserPage = 0;
      artBrowserRender(false);
    }, 250);
  });
  panel.appendChild(search);
  var clear = artButton('Clear filters', function () {
    artBrowserFilters = { collection: 'Reframed Gallery' };
    search.value = '';
    artBrowserPage = 0;
    artBrowserRender(true);
  });
  clear.id = 'art-browser-clear';
  panel.appendChild(clear);
  var save = artButton('Use results as screensaver', artBrowserSave);
  save.id = 'art-browser-save';
  panel.appendChild(save);
  var exit = artButton('Return to Luma', leave);
  exit.id = 'art-browser-exit';
  panel.appendChild(exit);
  var grid = artElement('div');
  grid.id = 'art-browser-grid';
  panel.appendChild(grid);
  var previous = artButton('‹ Previous', function () {
    artBrowserPage--;
    artBrowserRender(true);
  });
  previous.id = 'art-browser-previous';
  panel.appendChild(previous);
  var page = artElement('span');
  page.id = 'art-browser-page';
  panel.appendChild(page);
  var next = artButton('Next ›', function () {
    artBrowserPage++;
    artBrowserRender(true);
  });
  next.id = 'art-browser-next';
  panel.appendChild(next);
  artBrowserShow();
}
function artBrowserKey(event) {
  artBrowserTouch();
  if (!artBrowserSession) return false;
  var key = event.keyCode || event.which;
  if (!artBrowserVisible) {
    if (key === 27 || key === 461) {
      artBrowserShow();
      return true;
    }
    if (key === 13) {
      var item = artItems[artIndex];
      if (item) {
        var at = artBrowserFavorites.indexOf(item.id);
        if (at < 0) artBrowserFavorites.push(item.id);
        else artBrowserFavorites.splice(at, 1);
        artWrite('luma-art-favorites-v1', artBrowserFavorites);
        notice.textContent = at < 0 ? 'Added to favorites' : 'Removed from favorites';
      }
      return true;
    }
    if (key === 37 || key === 39) {
      if (key === 37) artIndex = (artIndex - 2 + artItems.length) % artItems.length;
      artAdvance();
      return true;
    }
    return false;
  }
  var active = document.activeElement;
  if (active && active.tagName === 'INPUT') {
    if (key === 13 && active.readOnly) {
      active.readOnly = false;
      active.blur();
      active.focus();
      return true;
    }
    if (!active.readOnly) {
      if (key === 13 || key === 27 || key === 461) {
        active.readOnly = true;
        active.blur();
        artBrowserFilters.query = active.value;
        artBrowserPage = 0;
        artBrowserRender(true);
        return true;
      }
      return false;
    }
  }
  if (key === 27 || key === 461) {
    leave();
    return true;
  }
  if (key === 13) {
    if (active && active.click) active.click();
    return true;
  }
  if (key < 37 || key > 40) return false;
  var nodes = Array.prototype.slice
    .call(document.querySelectorAll('#art-browser [data-art-nav]'))
    .filter(function (node) {
      return !node.disabled;
    });
  if (!active || nodes.indexOf(active) < 0) {
    if (nodes.length) nodes[0].focus();
    return true;
  }
  var from = active.getBoundingClientRect();
  var x = from.left + from.width / 2,
    y = from.top + from.height / 2,
    best = null,
    score = Infinity;
  nodes.forEach(function (node) {
    if (node === active) return;
    var rect = node.getBoundingClientRect();
    var dx = rect.left + rect.width / 2 - x,
      dy = rect.top + rect.height / 2 - y;
    if (
      (key === 37 && dx >= -1) ||
      (key === 39 && dx <= 1) ||
      (key === 38 && dy >= -1) ||
      (key === 40 && dy <= 1)
    )
      return;
    var primary = key === 37 || key === 39 ? Math.abs(dx) : Math.abs(dy),
      cross = key === 37 || key === 39 ? Math.abs(dy) : Math.abs(dx);
    var value = primary + cross * 2;
    if (value < score) {
      score = value;
      best = node;
    }
  });
  if (best) best.focus();
  return true;
}
window.artBrowserInit = artBrowserInit;
window.artBrowserStop = artBrowserStop;
window.artBrowserKey = artBrowserKey;
window.artBrowserState = function () {
  return {
    visible: artBrowserVisible,
    session: artBrowserSession,
    tab: artBrowserTab,
    page: artBrowserPage,
    total: artBrowserCatalog.length,
    results: artBrowserResults.length,
    filters: artBrowserFilters,
    favorites: artBrowserFavorites.length
  };
};
