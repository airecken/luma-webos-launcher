/* Pure catalog filtering shared by the TV browser and its saved screensaver. ES5. */
(function (root) {
  'use strict';
  function contains(values, value) {
    return !value || (values || []).indexOf(value) !== -1;
  }
  function filter(catalog, settings, favorites) {
    settings = settings || {};
    favorites = favorites || [];
    var query = String(settings.query || '')
      .toLowerCase()
      .trim();
    return catalog.filter(function (item) {
      return (
        (!settings.artist || item.artist === settings.artist) &&
        contains(item.collections, settings.collection) &&
        contains(item.tags, settings.tag) &&
        contains(item.colors, settings.color) &&
        (!settings.favorites || favorites.indexOf(item.id) !== -1) &&
        (!query ||
          [item.title, item.artist, item.date, (item.tags || []).join(' ')]
            .join(' ')
            .toLowerCase()
            .indexOf(query) !== -1)
      );
    });
  }
  function facet(catalog, kind) {
    var counts = Object.create(null);
    catalog.forEach(function (item) {
      var values =
        kind === 'artists'
          ? [item.artist]
          : kind === 'collections'
            ? item.collections
            : kind === 'tags'
              ? item.tags
              : item.colors;
      (values || []).forEach(function (value) {
        if (value) counts[value] = (counts[value] || 0) + 1;
      });
    });
    return Object.keys(counts)
      .sort(function (a, b) {
        return a.localeCompare(b);
      })
      .map(function (name) {
        return { name: name, count: counts[name] };
      });
  }
  root.ArtModel = { filter: filter, facet: facet };
})(window);
