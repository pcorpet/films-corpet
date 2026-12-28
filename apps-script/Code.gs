/**
 * Soirée cinéma — private-by-spreadsheet read-only web app.
 * Configure SPREADSHEET_ID in Project Settings > Script Properties.
 */
function doGet(event) {
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle('Soirée cinéma en famille')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Include an Apps Script HTML file (Styles or Client). */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/** Called from the authenticated app; Sheets permissions are those of the accessing user. */
function getFilmsForViewer() {
  return getFilms();
}

/** Save one member's vote for a uniquely named film. */
function saveVote(title, member, vote) {
  member = String(member || '').trim();
  var allowedVotes = { '1': 1, '0': 0, '-1': -1, '': '' };
  var voteKey = vote === null || vote === undefined ? '' : String(vote);
  if (!member || !Object.prototype.hasOwnProperty.call(allowedVotes, voteKey)) {
    throw new Error('Vote invalide. Rechargez la page et réessayez.');
  }
  return writeFilmCell_(title, allowedVotes[voteKey], function (headers, spreadsheet, properties) {
    var column = headers.indexOf(member);
    if (column < 0 || getMemberData(spreadsheet, properties.getProperty('MEMBERS_SHEET_NAME') || 'Personnes').members.indexOf(member) < 0) {
      throw new Error('Membre ou colonne de vote introuvable. Rechargez la page.');
    }
    return column;
  });
}

/** Say whether a uniquely named film is one to see on the big screen. */
function saveBigScreen(title, bigScreen) {
  return writeFilmCell_(title, bigScreen === true ? 'oui' : '', function (headers) {
    var column = bigScreenColumn_(headers);
    if (column < 0) throw new Error('Colonne « Sur grand écran » introuvable.');
    return column;
  });
}

/** Write one cell on the row of a uniquely named film; findColumn picks the column. */
function writeFilmCell_(title, value, findColumn) {
  title = String(title || '').trim();
  if (!title) throw new Error('Film introuvable. Rechargez la page.');

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var properties = PropertiesService.getScriptProperties();
    var spreadsheetId = properties.getProperty('SPREADSHEET_ID');
    var sheetName = properties.getProperty('FILM_SHEET_NAME') || 'Films';
    if (!spreadsheetId) throw new Error('Configuration manquante : SPREADSHEET_ID.');
    var spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    var sheet = spreadsheet.getSheetByName(sheetName);
    if (!sheet) throw new Error('Onglet introuvable : ' + sheetName);
    var values = sheet.getDataRange().getDisplayValues();
    if (values.length < 4) throw new Error('Aucun film trouvé.');
    var headers = values[2].map(function (header) { return String(header || '').trim(); });
    var titleColumn = headers.indexOf('Film');
    if (titleColumn < 0) throw new Error('Colonne introuvable : Film');
    var column = findColumn(headers, spreadsheet, properties);
    var rows = [];
    for (var i = 3; i < values.length; i++) {
      if (String(values[i][titleColumn] || '').trim() === title) rows.push(i + 1);
    }
    if (rows.length !== 1) throw new Error(rows.length ? 'Plusieurs films portent ce titre. Modification non enregistrée.' : 'Film introuvable. Rechargez la page.');
    sheet.getRange(rows[0], column + 1).setValue(value);
    return true;
  } finally {
    lock.releaseLock();
  }
}

/** Return only the fields used by the selector. */
function getFilms() {
  var properties = PropertiesService.getScriptProperties();
  var spreadsheetId = properties.getProperty('SPREADSHEET_ID');
  var sheetName = properties.getProperty('FILM_SHEET_NAME') || 'Films';
  var membersSheetName = properties.getProperty('MEMBERS_SHEET_NAME') || 'Personnes';
  if (!spreadsheetId) {
    throw new Error('Configuration manquante : ajouter SPREADSHEET_ID dans les propriétés du script.');
  }

  var spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  var sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet) throw new Error('Onglet introuvable : ' + sheetName);

  var values = sheet.getDataRange().getDisplayValues();
  if (values.length < 4) return { members: [], films: [], spreadsheetUrl: spreadsheet.getUrl() };

  // Row 3 contains the headers; rows 4+ contain films. Ignore the formula control rows.
  var headers = values[2].map(function (value) { return String(value || '').trim(); });
  var memberData = getMemberData(spreadsheet, membersSheetName);
  var memberHeaders = memberData.members;
  var memberColumns = memberHeaders.map(function (name) { return headers.indexOf(name); });
  var bigScreenColumn = bigScreenColumn_(headers);
  var films = values.slice(3).filter(function (row) { return row[0] && row[0].trim(); }).map(function (row) {
    var votes = {};
    memberHeaders.forEach(function (name, index) {
      var column = memberColumns[index];
      votes[name] = column < 0 || row[column] === '' ? null : Number(row[column]);
    });
    function cell(name) {
      var index = headers.indexOf(name);
      return index < 0 ? '' : String(row[index] || '').trim();
    }
    return {
      title: cell('Film'),
      age: parseFloat(cell('PEGI')) || null,
      duration: cell('DUREE'),
      genre: cell('Type de film'),
      availability: cell('Dispo sur'),
      poster: /^https:\/\//i.test(cell('Affiche')) ? cell('Affiche') : '',
      bigScreen: bigScreenColumn >= 0 && textKey_(row[bigScreenColumn]) === 'oui',
      votes: votes
    };
  });
  return { members: memberHeaders, memberInfo: memberData.memberInfo, films: films, hasBigScreen: bigScreenColumn >= 0, spreadsheetUrl: spreadsheet.getUrl() };
}

/** "Sur Grand Ecran " and "sur grand écran" name the same column; "Oui" and "oui" the same answer. */
function textKey_(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function bigScreenColumn_(headers) {
  return headers.map(textKey_).indexOf('sur grand ecran');
}

/** Read member names and details from the spreadsheet, never from source code. */
function getMemberData(spreadsheet, sheetName) {
  var sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet) return { members: [], memberInfo: {} };

  var values = sheet.getDataRange().getDisplayValues();
  if (values.length < 2) return { members: [], memberInfo: {} };
  var headers = values[0].map(function (value) { return String(value || '').trim().toLocaleLowerCase(); });
  var nameColumn = headers.indexOf('prénom');
  var birthYearColumn = headers.indexOf('année de naissance');
  var genderColumn = headers.indexOf('genre');
  if (nameColumn < 0) return { members: [], memberInfo: {} };
  var currentYear = Number(Utilities.formatDate(new Date(), spreadsheet.getSpreadsheetTimeZone(), 'yyyy'));
  var members = [];
  var memberInfo = {};

  values.slice(1).forEach(function (row) {
    var name = String(row[nameColumn] || '').trim();
    if (!name || members.indexOf(name) >= 0) return;
    var birthYear = birthYearColumn < 0 ? NaN : Number(row[birthYearColumn]);
    var genderText = genderColumn < 0 ? '' : String(row[genderColumn] || '').trim().toLocaleLowerCase();
    members.push(name);
    memberInfo[name] = {
      age: Number.isInteger(birthYear) && birthYear > 1900 ? currentYear - birthYear : null,
      gender: ['f', 'femme', 'féminin', 'feminin'].indexOf(genderText) >= 0 ? 'f' :
        (['m', 'homme', 'masculin'].indexOf(genderText) >= 0 ? 'm' : '')
    };
  });
  return { members: members, memberInfo: memberInfo };
}
