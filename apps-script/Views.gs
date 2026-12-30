/**
 * "Marquer vu": record in the "Vu" sheet that the present members saw a film today.
 * Everything runs as the visitor, so only people who can edit the spreadsheet can write.
 */

/**
 * Add today's viewing, or complete the initials of today's row for the same film.
 * Returns the viewing and what undoViewing needs; undo is null if nothing changed.
 */
function markSeen(title, members) {
  return withViewsSheet_(function (views) {
    var film = readFilmRows_(openFilmSheet_()).filter(function (row) { return viewKey_(row.title) === viewKey_(title); })[0];
    if (!film) throw new Error('Film introuvable. Rechargez la page.');
    var known = getMemberData(views.spreadsheet, PropertiesService.getScriptProperties().getProperty('MEMBERS_SHEET_NAME') || 'Personnes').members;
    var present = known.filter(function (name) { return (members || []).indexOf(name) >= 0; });
    if (!present.length) throw new Error('Choisissez qui a vu le film.');

    var today = Utilities.formatDate(new Date(), views.timeZone, 'yyyy-MM-dd');
    var index = views.layout.header + 1;
    while (index < views.values.length && !(viewKey_(views.values[index][views.layout.film]) === viewKey_(film.title) &&
        isoDate_(views.values[index][views.layout.date], views.timeZone) === today)) index++;
    var exists = index < views.values.length;
    var previous = exists ? String(views.values[index][views.layout.who] || '').trim() : null;
    var who = previous || '';
    present.forEach(function (name) {
      var initial = name.charAt(0).toLocaleUpperCase();
      if (who.toLocaleUpperCase().indexOf(initial) < 0) who += initial;
    });
    // An empty "Qui ?" already counts for everyone: keep it.
    if (exists && (previous === '' || who === previous)) {
      return { view: { date: today, who: previous }, undo: null };
    }

    var row;
    if (exists) {
      row = index + 1;
    } else {
      var last = views.sheet.getLastRow();
      views.sheet.insertRowAfter(last);
      row = last + 1;
      views.sheet.getRange(row, views.layout.date + 1).setValue(Utilities.parseDate(today + ' 12:00', views.timeZone, 'yyyy-MM-dd HH:mm'));
      views.sheet.getRange(row, views.layout.film + 1).setNumberFormat('@').setValue(film.title); // "1917" stays a title.
    }
    views.sheet.getRange(row, views.layout.who + 1).setValue(who);
    return { view: { date: today, who: who }, undo: { row: row, title: film.title, date: today, who: who, previous: previous } };
  });
}

/** Undo markSeen, only if its row has not changed since. */
function undoViewing(undo) {
  return withViewsSheet_(function (views) {
    var row = views.values[Number(undo && undo.row) - 1];
    if (!row || Number(undo.row) <= views.layout.header + 1 ||
        viewKey_(row[views.layout.film]) !== viewKey_(undo.title) ||
        isoDate_(row[views.layout.date], views.timeZone) !== undo.date ||
        String(row[views.layout.who] || '').trim() !== undo.who) {
      throw new Error('L’onglet « Vu » a changé entre-temps. Corrigez-le directement dans la feuille.');
    }
    if (undo.previous === null) views.sheet.deleteRow(Number(undo.row));
    else views.sheet.getRange(Number(undo.row), views.layout.who + 1).setValue(String(undo.previous));
    return true;
  });
}

function withViewsSheet_(action) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var properties = PropertiesService.getScriptProperties();
    var spreadsheetId = properties.getProperty('SPREADSHEET_ID');
    if (!spreadsheetId) throw new Error('Configuration manquante : SPREADSHEET_ID.');
    var spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    var name = properties.getProperty('VIEWS_SHEET_NAME') || 'Vu';
    var sheet = spreadsheet.getSheetByName(name);
    if (!sheet) throw new Error('Onglet introuvable : ' + name);
    var values = sheet.getDataRange().getValues();
    var layout = viewsLayout_(values);
    if (!layout) throw new Error('Colonnes « Date », « Film » et « Qui ? » introuvables dans l’onglet ' + name + '.');
    var result = action({ spreadsheet: spreadsheet, sheet: sheet, values: values, layout: layout, timeZone: spreadsheet.getSpreadsheetTimeZone() });
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}
