// Blodtrycksappen – Google Apps Script (ersätter ditt nuvarande doPost)
//
// Appen skickar systolic, diastolic, pulse och ett unikt id per mätning.
// Skriptet sätter själv tidsstämpel (svensk tid) och mätningsnummer (1 eller 2)
// och lägger raden sist i fliken "Aktuell mätserie".
//
// Kolumner i fliken: Timestamp | Sys | Dia | Puls | Mätning | Id
//
// Id används för att känna igen en omsändning: om appen inte fick svar och
// trycker Spara igen med samma id sparas ingen ny rad.

const SHEET_NAME = 'Aktuell mätserie';
const TZ = 'Europe/Stockholm';
const TS_FORMAT = 'yyyy-MM-dd HH:mm';
const MAX_MEASUREMENTS = 28;   // 2 + 2 per dag i 7 dagar
const PAIR_WINDOW_MIN = 15;    // mätning 2 om förra mätningen var högst så här många minuter sen
const ID_COLUMN = 6;           // F

// Används av appens startskärm för att visa "Nästa mätning: X av 28"
function doGet() {
  try {
    const sheet = getSheet_();
    return json_({ status: 'ok', count: dataRowCount_(sheet), total: MAX_MEASUREMENTS });
  } catch (err) {
    return json_({ status: 'error', message: String(err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);

    const sheet = getSheet_();
    const data = JSON.parse(e.postData.contents);
    const sys = toInt_(data.systolic);
    const dia = toInt_(data.diastolic);
    const pulse = toInt_(data.pulse);

    if (sys === null || dia === null || pulse === null) {
      return json_({ status: 'error', message: 'Övertryck, undertryck och puls måste vara heltal.' });
    }
    if (sys < 50 || sys > 300 || dia < 30 || dia > 200 || pulse < 20 || pulse > 250 || sys <= dia) {
      return json_({ status: 'error', message: 'Värdena ser inte rimliga ut.' });
    }

    const count = dataRowCount_(sheet);

    // Redan sparad (omsändning)? Svara som förra gången, utan ny rad.
    // Kontrolleras före "full" så att en omsändning av sista mätningen också lyckas.
    const id = typeof data.id === 'string' ? data.id.trim() : '';
    if (id && count > 0) {
      const hit = sheet.getRange(2, ID_COLUMN, count, 1)
        .createTextFinder(id).matchEntireCell(true).findNext();
      if (hit) {
        const r = hit.getRow();
        return json_({
          status: 'success',
          count: r - 1,
          total: MAX_MEASUREMENTS,
          measurement: Number(sheet.getRange(r, 5).getValue()),
          duplicate: true
        });
      }
    }

    if (count >= MAX_MEASUREMENTS) {
      return json_({ status: 'full', count: count, total: MAX_MEASUREMENTS });
    }

    const now = new Date();
    let measurement = 1;

    if (count > 0) {
      const last = sheet.getRange(sheet.getLastRow(), 1, 1, 5).getValues()[0];
      const lastTime = toTime_(last[0]);
      const lastNo = Number(last[4]);
      if (lastTime !== null && lastNo === 1) {
        const diffMin = (now.getTime() - lastTime) / 60000;
        if (diffMin >= 0 && diffMin <= PAIR_WINDOW_MIN) measurement = 2;
      }
    }

    const row = sheet.getLastRow() + 1;
    // Tidsstämpeln sparas som text så att den ser likadan ut oavsett Sheetets tidszon
    sheet.getRange(row, 1).setNumberFormat('@').setValue(Utilities.formatDate(now, TZ, TS_FORMAT));
    sheet.getRange(row, 2, 1, 5).setValues([[sys, dia, pulse, measurement, id]]);
    SpreadsheetApp.flush();

    return json_({
      status: 'success',
      count: count + 1,
      total: MAX_MEASUREMENTS,
      measurement: measurement
    });
  } catch (err) {
    return json_({ status: 'error', message: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function getSheet_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('Fliken "' + SHEET_NAME + '" finns inte.');
  return sheet;
}

// Antal datarader (rad 1 är rubriker)
function dataRowCount_(sheet) {
  return Math.max(0, sheet.getLastRow() - 1);
}

function toInt_(v) {
  const n = Number(v);
  return (v !== null && v !== '' && Number.isInteger(n)) ? n : null;
}

// Tolkar värdet i kolumn A (text "yyyy-MM-dd HH:mm" eller ett riktigt datum) till millisekunder
function toTime_(v) {
  try {
    if (v instanceof Date) return v.getTime();
    return Utilities.parseDate(String(v), TZ, TS_FORMAT).getTime();
  } catch (err) {
    return null;
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
