/**
 * Fill the "Dispo sur" column with the family's streaming services, using TMDB (JustWatch data),
 * and the "Affiche" column with the address of the film poster.
 *
 * Run updateAvailability() from the editor or from a weekly time-driven trigger created by hand
 * in the editor: creating it from code would need one more permission from every web app visitor.
 * Optional feature: without the TMDB_TOKEN script property (TMDB "API Read Access Token"),
 * nothing is read, written or displayed.
 *
 * The "TMDB" column links each row to a TMDB entry:
 *   movie/123 or tv/123   confirmed; a pasted TMDB URL works too
 *   ? movie/123 Title     suggestion to check: remove the "?" to confirm it
 *   -                     never look this row up
 *   (empty)               looked up on the next run
 *
 * Only empty "Affiche" cells are filled: any https image address pasted by hand is kept.
 */
var AVAILABILITY_COUNTRY = 'FR';
var TMDB_COLUMN_NAME = 'TMDB';
var AVAILABILITY_COLUMN_NAME = 'Dispo sur';
var POSTER_COLUMN_NAME = 'Affiche';
// Sharp enough for the thumbnail of a card on a high density screen.
var CARD_POSTER_URL = 'https://image.tmdb.org/t/p/w185';
// Apps Script stops executions after 6 minutes: stop searching early enough to save the results.
var SEARCH_BUDGET_MS = 3.5 * 60 * 1000;
var RUNTIME_TOLERANCE_MINUTES = 5;

// `provider` is anchored so that paid add-ons ("Paramount+ Amazon Channel") do not count.
// `labels` are the normalized ways of writing the service in the sheet; `name` is what we write.
var STREAMING_SERVICES = [
  { name: 'Netflix', provider: /^netflix\b/i, labels: ['netflix'] },
  { name: 'Disney+', provider: /^disney\s*(\+|plus)/i, labels: ['disney', 'disney plus'] },
  { name: 'Amazon Prime', provider: /^amazon prime video\b/i, labels: ['amazon prime', 'prime video', 'amazon prime video'] }
];

/** Also used by Index.html to credit the data sources only when they are used. */
function isAvailabilityEnabled_() {
  return Boolean(getTmdbToken_());
}

function getTmdbToken_() {
  return String(PropertiesService.getScriptProperties().getProperty('TMDB_TOKEN') || '').trim();
}

/** Entry point: match new films with TMDB, then refresh their availability. */
function updateAvailability() {
  var token = getTmdbToken_();
  if (!token) {
    console.log('TMDB_TOKEN absent : disponibilités non mises à jour.');
    return;
  }
  var startedAt = Date.now();
  var properties = PropertiesService.getScriptProperties();
  var spreadsheetId = properties.getProperty('SPREADSHEET_ID');
  if (!spreadsheetId) throw new Error('Configuration manquante : SPREADSHEET_ID.');
  var sheetName = properties.getProperty('FILM_SHEET_NAME') || 'Films';
  var sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName(sheetName);
  if (!sheet) throw new Error('Onglet introuvable : ' + sheetName);
  ensureTmdbColumns_(sheet);

  // No script lock here: it is shared with saveVote and would block votes for minutes.
  var references = {};
  var pending = 0;
  readAvailabilityRows_(sheet).rows.forEach(function (row) {
    if (row.key in references) return;
    if (row.tmdb) {
      references[row.key] = row.tmdb;
    } else if (Date.now() - startedAt > SEARCH_BUDGET_MS) {
      pending++;
    } else {
      try {
        references[row.key] = findTmdbReference_(row.title, row.duration, token);
      } catch (error) {
        console.warn('Recherche impossible pour « ' + row.title + ' » : ' + error.message);
      }
    }
  });
  var details = fetchDetails_(Object.keys(references).map(function (key) {
    return parseTmdbReference_(references[key]);
  }).filter(Boolean), token);

  // Rows may have been sorted or edited meanwhile, so read them again and match them by content.
  var current = readAvailabilityRows_(sheet);
  var changed = 0;
  var posters = 0;
  var toCheck = 0;
  current.rows.forEach(function (row) {
    var reference = references[row.key];
    if (!reference) return;
    if (!row.tmdb) sheet.getRange(row.number, current.tmdbColumn + 1).setValue(reference);
    if (reference.charAt(0) === '?') toCheck++;
    var detail = details[parseTmdbReference_(reference)];
    if (!detail) return; // Unconfirmed film or failed request: leave the cells alone.
    if (!row.poster && detail.poster) {
      sheet.getRange(row.number, current.posterColumn + 1).setValue(detail.poster);
      posters++;
    }
    var available = detail.services;
    if (!available) return;
    var value = mergeAvailability_(row.availability, available);
    if (value === row.availability) return;
    sheet.getRange(row.number, current.availabilityColumn + 1).setValue(value);
    changed++;
  });
  console.log(changed + ' disponibilité(s) modifiée(s), ' + posters + ' affiche(s) ajoutée(s), ' + toCheck + ' correspondance(s) à vérifier.');
  if (pending) console.log(pending + ' film(s) pas encore cherché(s) : relancer updateAvailability.');
}

/** Add the script columns inside the filtered range, so that sorting moves them with their film. */
function ensureTmdbColumns_(sheet) {
  ensureColumnAfter_(sheet, TMDB_COLUMN_NAME, AVAILABILITY_COLUMN_NAME);
  ensureColumnAfter_(sheet, POSTER_COLUMN_NAME, TMDB_COLUMN_NAME);
}

function ensureColumnAfter_(sheet, name, previousName) {
  var headers = readHeaders_(sheet.getDataRange().getDisplayValues());
  if (headers.indexOf(name) >= 0) return;
  var previousColumn = headers.indexOf(previousName);
  if (previousColumn < 0) throw new Error('Colonne introuvable : ' + previousName);
  sheet.insertColumnAfter(previousColumn + 1);
  sheet.getRange(3, previousColumn + 2).setValue(name);
}

function readHeaders_(values) {
  return (values[2] || []).map(function (value) { return String(value || '').trim(); });
}

function readAvailabilityRows_(sheet) {
  var values = sheet.getDataRange().getDisplayValues();
  var headers = readHeaders_(values);
  var titleColumn = headers.indexOf('Film');
  var durationColumn = headers.indexOf('DUREE');
  var availabilityColumn = headers.indexOf(AVAILABILITY_COLUMN_NAME);
  var tmdbColumn = headers.indexOf(TMDB_COLUMN_NAME);
  var posterColumn = headers.indexOf(POSTER_COLUMN_NAME);
  if (titleColumn < 0 || availabilityColumn < 0 || tmdbColumn < 0 || posterColumn < 0) {
    throw new Error('Colonnes attendues : Film, ' + [AVAILABILITY_COLUMN_NAME, TMDB_COLUMN_NAME, POSTER_COLUMN_NAME].join(', ') + '.');
  }
  var rows = [];
  for (var i = 3; i < values.length; i++) {
    var title = values[i][titleColumn].trim();
    if (!title) continue;
    var duration = durationColumn < 0 ? '' : values[i][durationColumn].trim();
    var tmdb = values[i][tmdbColumn].trim();
    rows.push({
      number: i + 1,
      key: JSON.stringify([title, duration, tmdb]),
      title: title,
      duration: duration,
      tmdb: tmdb,
      availability: values[i][availabilityColumn].trim(),
      poster: values[i][posterColumn].trim()
    });
  }
  return { rows: rows, availabilityColumn: availabilityColumn, tmdbColumn: tmdbColumn, posterColumn: posterColumn };
}

/** Existing text is kept, except services that no longer have the film. Empty cells are filled. */
function mergeAvailability_(existing, available) {
  var parts = existing.split(/[,;\/\n]/).map(function (part) { return part.trim(); }).filter(Boolean);
  var kept = parts.filter(function (part) {
    var label = normalizeTitle_(part);
    var service = STREAMING_SERVICES.filter(function (item) { return item.labels.indexOf(label) >= 0; })[0];
    return !service || available.indexOf(service.name) >= 0;
  });
  if (!kept.length) return available.join(', ');
  return kept.length === parts.length ? existing : kept.join(', ');
}

/** Return "movie/123" or "tv/123" for a confirmed reference (or TMDB URL), else ''. */
function parseTmdbReference_(value) {
  if (/^\s*\?/.test(value)) return '';
  var match = /(?:^|\/)(movie|tv)\/(\d+)/.exec(value.trim());
  return match ? match[1] + '/' + match[2] : '';
}

/** Return a confirmed reference only when title and runtime leave no doubt, else a suggestion. */
function findTmdbReference_(title, duration, token) {
  var isSeries = /\bsaison\b|\bs[ée]rie\b/i.test(title) || /\/\s*ep/i.test(duration);
  var isRemake = /\(live action\)/i.test(title);
  var year = (/\((\d{4})\)/.exec(title) || [])[1];
  var query = title.replace(/\([^)]*\)/g, ' ').replace(/\bsaison\s*\d+/i, ' ').replace(/\s+/g, ' ').trim();
  var type = isSeries ? 'tv' : 'movie';
  var path = 'search/' + type + '?language=fr-FR&region=' + AVAILABILITY_COUNTRY + '&query=' + encodeURIComponent(query);
  if (year) path += (isSeries ? '&first_air_date_year=' : '&primary_release_year=') + year;
  var results = tmdbFetchAll_([path], token)[0].results;
  if (!results.length) return '? aucun résultat';

  var wanted = normalizeTitle_(query);
  var exact = results.filter(function (item) {
    return [item.title, item.original_title, item.name, item.original_name].some(function (name) {
      return name && normalizeTitle_(name) === wanted;
    });
  });
  var candidates = (exact.length ? exact : results).slice(0, 8);
  var minutes = isSeries ? null : parseMinutes_(duration);
  if (minutes === null) {
    // Without a runtime to compare, only trust a single exact match.
    return describeReference_(type, candidates[0], exact.length === 1 && !isRemake);
  }

  var details = tmdbFetchAll_(candidates.map(function (item) { return 'movie/' + item.id; }), token);
  var gaps = details.map(function (detail) {
    return detail.runtime ? Math.abs(detail.runtime - minutes) : Infinity;
  });
  var close = candidates.filter(function (item, index) { return gaps[index] <= RUNTIME_TOLERANCE_MINUTES; });
  var best = close[0] || candidates[0];
  return describeReference_(type, best, exact.length > 0 && close.length === 1);
}

function describeReference_(type, item, isSure) {
  var reference = type + '/' + item.id;
  if (isSure) return reference;
  var year = String(item.release_date || item.first_air_date || '').slice(0, 4);
  return '? ' + reference + ' ' + (item.title || item.name) + (year ? ' (' + year + ')' : '');
}

function normalizeTitle_(value) {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/œ/g, 'oe').replace(/&/g, ' et ').replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Parse "1h45", "2h" or "40m"; return null for anything else. */
function parseMinutes_(duration) {
  var match = /^(?:(\d+)\s*h)?\s*(?:(\d+)\s*(?:m|min)?)?$/i.exec(duration);
  if (!match || (!match[1] && !match[2])) return null;
  return Number(match[1] || 0) * 60 + Number(match[2] || 0);
}

/**
 * Map each reference to its poster address ('' if none) and its services (undefined if unknown),
 * with one request each; references whose request failed are left out.
 */
function fetchDetails_(references, token) {
  references = references.filter(function (item, index) { return references.indexOf(item) === index; });
  var details = {};
  var paths = references.map(function (item) { return item + '?language=fr-FR&append_to_response=watch/providers'; });
  tmdbFetchAll_(paths, token, true).forEach(function (data, index) {
    if (!data) return;
    var detail = { poster: data.poster_path ? CARD_POSTER_URL + data.poster_path : '' };
    var providersByCountry = (data['watch/providers'] || {}).results;
    if (providersByCountry) {
      var country = providersByCountry[AVAILABILITY_COUNTRY] || {};
      var providers = (country.flatrate || []).concat(country.ads || []);
      detail.services = STREAMING_SERVICES.filter(function (service) {
        return providers.some(function (provider) { return service.provider.test(provider.provider_name); });
      }).map(function (service) { return service.name; });
    }
    details[references[index]] = detail;
  });
  return details;
}

/** GET several TMDB paths. With skipErrors, a failed request gives null instead of throwing. */
function tmdbFetchAll_(paths, token, skipErrors) {
  var output = [];
  for (var start = 0; start < paths.length; start += 20) {
    // The token goes in a header, never in the URL, so that error messages cannot reveal it.
    var requests = paths.slice(start, start + 20).map(function (path) {
      return {
        url: 'https://api.themoviedb.org/3/' + path,
        headers: { Authorization: 'Bearer ' + token },
        muteHttpExceptions: true
      };
    });
    var responses = UrlFetchApp.fetchAll(requests);
    if (responses.some(function (response) { return response.getResponseCode() === 429; })) {
      Utilities.sleep(2000);
      responses = UrlFetchApp.fetchAll(requests);
    }
    responses.forEach(function (response, index) {
      var code = response.getResponseCode();
      if (code === 200) {
        output.push(JSON.parse(response.getContentText()));
        return;
      }
      if (code === 401) throw new Error('TMDB refuse le jeton : vérifier TMDB_TOKEN.');
      var message = 'TMDB a répondu ' + code + ' pour ' + paths[start + index];
      if (!skipErrors) throw new Error(message);
      console.warn(message);
      output.push(null);
    });
  }
  return output;
}
