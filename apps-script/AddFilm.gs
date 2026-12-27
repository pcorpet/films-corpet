/**
 * Add a film to the sheet from the protected web app, helped by a TMDB search.
 *
 * Everything runs as the visitor: opening the spreadsheet first means that only people
 * with access to it can use these functions, including the TMDB token.
 * Without TMDB_TOKEN, films can still be typed in by hand, with the same duplicate checks.
 */
var TMDB_POSTER_URL = 'https://image.tmdb.org/t/p/w92';

/** TMDB matches for the typed text, each flagged if the list seems to have it already. */
function searchFilmsToAdd(query) {
  var sheet = openFilmSheet_();
  var token = getTmdbToken_();
  query = String(query || '').trim().slice(0, 100);
  if (!token) return { enabled: false, results: [] };
  if (query.length < 2) return { enabled: true, results: [] };
  var rows = readFilmRows_(sheet);
  var data = tmdbFetchAll_(['search/multi?language=fr-FR&include_adult=false&query=' + encodeURIComponent(query)], token)[0];
  var results = data.results.filter(function (item) {
    return item.media_type === 'movie' || item.media_type === 'tv';
  }).slice(0, 8).map(function (item) {
    var film = {
      reference: item.media_type + '/' + item.id,
      title: item.title || item.name,
      originalTitle: item.original_title || item.original_name || '',
      year: String(item.release_date || item.first_air_date || '').slice(0, 4),
      poster: item.poster_path ? TMDB_POSTER_URL + item.poster_path : ''
    };
    film.duplicate = findDuplicate_(rows, film);
    return film;
  });
  return { enabled: true, results: results };
}

/** Values used to prefill the form; the family can correct them before saving. */
function getFilmToAdd(reference) {
  openFilmSheet_();
  var token = getTmdbToken_();
  reference = String(reference || '');
  if (!token || !/^(movie|tv)\/\d+$/.test(reference)) throw new Error('Film TMDB inconnu. Relancez la recherche.');
  var isSeries = reference.indexOf('tv/') === 0;
  var detail = tmdbFetchAll_([reference + '?language=fr-FR&append_to_response=' + (isSeries ? 'content_ratings' : 'release_dates')], token)[0];
  var minutes = isSeries
    ? (detail.episode_run_time || [])[0] || (detail.last_episode_to_air || {}).runtime
    : detail.runtime;
  var services = (fetchDetails_([reference], token)[reference] || {}).services || [];
  return {
    age: frenchAge_(detail, isSeries),
    duration: formatDuration_(minutes, isSeries),
    genre: ((detail.genres || [])[0] || {}).name || '',
    availability: services.join(', ')
  };
}

/** Append one film. Refuses duplicates; a merely similar title needs confirmSimilar. */
function addFilm(film) {
  film = film || {};
  var title = String(film.title || '').replace(/\s+/g, ' ').trim();
  var genre = String(film.genre || '').trim();
  var duration = String(film.duration || '').trim();
  var age = String(film.age === null || film.age === undefined ? '' : film.age).trim();
  var reference = String(film.reference || '');
  if (!title || title.length > 200 || genre.length > 80 || duration.length > 20 ||
      [title, genre, duration].some(function (value) { return /^[=+]/.test(value); }) ||
      (age && !/^(\d|1[0-8])$/.test(age)) || (reference && !/^(movie|tv)\/\d+$/.test(reference))) {
    throw new Error('Film invalide. Vérifiez le titre, l’âge (0 à 18) et la durée.');
  }

  var sheet = openFilmSheet_();
  var token = getTmdbToken_();
  // Fetched before locking: a slow TMDB must not hold up votes.
  var found = {};
  if (token && reference) {
    try {
      found = fetchDetails_([reference], token)[reference] || {};
    } catch (error) {
      console.warn('Disponibilité et affiche inconnues pour ' + reference + ' : ' + error.message);
    }
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var duplicate = findDuplicate_(readFilmRows_(sheet), { title: title, reference: reference });
    if (duplicate && (duplicate.level === 'same' || !film.confirmSimilar)) {
      return { added: false, duplicate: duplicate };
    }
    if (reference) ensureTmdbColumns_(sheet);
    var cells = { 'Film': title, 'PEGI': age, 'DUREE': duration, 'Type de film': genre };
    cells[AVAILABILITY_COLUMN_NAME] = (found.services || []).join(', ');
    cells[TMDB_COLUMN_NAME] = reference;
    cells[POSTER_COLUMN_NAME] = found.poster || '';
    writeFilmRow_(sheet, cells);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return { added: true, title: title, catalogue: getFilms() };
}

function openFilmSheet_() {
  var properties = PropertiesService.getScriptProperties();
  var spreadsheetId = properties.getProperty('SPREADSHEET_ID');
  if (!spreadsheetId) throw new Error('Configuration manquante : SPREADSHEET_ID.');
  var sheetName = properties.getProperty('FILM_SHEET_NAME') || 'Films';
  var sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName(sheetName);
  if (!sheet) throw new Error('Onglet introuvable : ' + sheetName);
  return sheet;
}

function readFilmRows_(sheet) {
  var values = sheet.getDataRange().getDisplayValues();
  var headers = readHeaders_(values);
  var titleColumn = headers.indexOf('Film');
  var tmdbColumn = headers.indexOf(TMDB_COLUMN_NAME);
  if (titleColumn < 0) throw new Error('Colonne introuvable : Film');
  var rows = [];
  for (var i = 3; i < values.length; i++) {
    var title = values[i][titleColumn].trim();
    if (title) rows.push({ number: i + 1, title: title, tmdb: tmdbColumn < 0 ? '' : values[i][tmdbColumn].trim() });
  }
  return rows;
}

/**
 * Return null, or the closest film already listed:
 * "same" (same TMDB entry or same title) cannot be added, "similar" can after confirmation.
 */
function findDuplicate_(rows, film) {
  var reference = film.reference || '';
  var title = titleKey_(film.title);
  var baseTitles = [film.title, film.originalTitle].filter(Boolean).map(baseTitleKey_);
  var same = null;
  var similar = null;
  rows.forEach(function (row) {
    var rowReference = parseTmdbReference_(row.tmdb);
    if (reference && rowReference === reference) {
      same = same || { level: 'same', reason: 'reference', title: row.title };
    } else if (titleKey_(row.title) === title) {
      same = same || { level: 'same', reason: 'title', title: row.title };
    } else if (baseTitles.indexOf(baseTitleKey_(row.title)) >= 0 ||
        (reference && (row.tmdb + ' ').indexOf(' ' + reference + ' ') >= 0)) {
      similar = similar || { level: 'similar', title: row.title };
    }
  });
  return same || similar;
}

function titleKey_(title) {
  // Titles in other alphabets normalize to nothing: compare them as written.
  return normalizeTitle_(title) || title.trim().toLowerCase();
}

/** Ignore "(2019)", "(live action)" or "saison 2", which tell apart versions of a title. */
function baseTitleKey_(title) {
  return titleKey_(title.replace(/\([^)]*\)/g, ' ').replace(/\bsaison\s*\d+/i, ' ').trim() || title);
}

/**
 * Insert the film inside the filtered range, just above the last film, and copy that row
 * so that formulas (score…), formats and validations follow. Votes are left empty.
 */
function writeFilmRow_(sheet, cells) {
  var rows = readFilmRows_(sheet);
  var headers = readHeaders_(sheet.getDataRange().getDisplayValues());
  var width = headers.length;
  var number = rows.length ? rows[rows.length - 1].number : 4;
  if (rows.length) {
    sheet.insertRowBefore(number);
    var template = sheet.getRange(number + 1, 1, 1, width);
    var target = sheet.getRange(number, 1, 1, width);
    template.copyTo(target);
    target.clearNote();
    template.getFormulas()[0].forEach(function (formula, column) {
      if (!formula) sheet.getRange(number, column + 1).clearContent();
    });
  }
  Object.keys(cells).forEach(function (name) {
    var column = headers.indexOf(name);
    if (column < 0 || cells[name] === '') return;
    var range = sheet.getRange(number, column + 1);
    if (name === 'Film') range.setNumberFormat('@'); // "1917" or "10/10" stay titles.
    range.setValue(name === 'PEGI' ? Number(cells[name]) : cells[name]);
  });
}

/** French certification as an age; "tous publics" counts as 3, unknown as ''. */
function frenchAge_(detail, isSeries) {
  var list = ((isSeries ? detail.content_ratings : detail.release_dates) || {}).results || [];
  var country = list.filter(function (item) { return item.iso_3166_1 === AVAILABILITY_COUNTRY; })[0];
  if (!country) return '';
  var certifications = isSeries ? [country.rating] : country.release_dates.map(function (item) { return item.certification; });
  var certification = certifications.filter(Boolean)[0] || '';
  if (/^(u|tp|tous publics)$/i.test(certification)) return '3';
  return (/\d+/.exec(certification) || [''])[0];
}

/** Same notation as the sheet: "1h45", "40m", or "25m/ep" for series. */
function formatDuration_(minutes, isSeries) {
  if (!minutes) return '';
  var hours = Math.floor(minutes / 60);
  var rest = minutes % 60;
  var text = hours ? hours + 'h' + (rest ? (rest < 10 ? '0' : '') + rest : '') : rest + 'm';
  return isSeries ? text + '/ep' : text;
}
