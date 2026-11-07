# Blodtryck

En liten installerbar webbapp (PWA) för att logga blodtryck. Man fotar
blodtrycksmätarens display, Gemini läser av värdena, man kontrollerar dem och
trycker **Spara**. Mätningen skrivs till ett Google Sheet via en Google Apps
Script-webbapp. Mätningarna samlas i serier om 28.

Appen har inget byggsteg och inga beroenden. Lägg filerna på valfri
HTTPS-värd (t.ex. GitHub Pages) och öppna sidan i telefonen.

| Fil | Innehåll |
|---|---|
| `index.html` | Hela appen: gränssnitt, avläsning, sparande, inställningar |
| `sw.js` | Service worker: nätet först, cache som reserv utan nät |
| `manifest.webmanifest`, `icon-*.png` | Gör appen installerbar |

## Inställningar i appen (⚙)

Båda sparas bara i telefonens `localStorage`.

- **Gemini API-nyckel** – skapas i Google AI Studio. Nyckeln skickas direkt
  från telefonen till Gemini, så begränsa den i Google Cloud Console: tillåt
  bara *Generative Language API* och, om möjligt, bara appens webbadress.
- **Adress till Apps Script-webbappen** – adressen som slutar på `/exec`
  (se nedan).

## Apps Script-delen

Skriptet är appens "server". Det ligger inte i det här repot utan i
Google-kalkylarket (**Tillägg → Apps Script**). Appen förutsätter att det
uppfyller gränssnittet nedan.

### Kalkylarket

Ett blad som heter **`Aktuell mätserie`** med en rubrikrad och sedan en rad per
mätning:

| A: Tidpunkt | B: Övertryck | C: Undertryck | D: Puls | E: Id |
|---|---|---|---|---|

Tidpunkten sätts av skriptet när mätningen tas emot. När serien är full (28
rader) arkiverar man den, t.ex. genom att kopiera bladet, och tömmer
dataraderna. Rubrikraden ska vara kvar.

### Gränssnitt

All kommunikation är JSON. Appen skickar POST med `Content-Type: text/plain`
för att slippa en CORS-förfrågan i förväg; skriptet läser kroppen från
`e.postData.contents`.

**`GET <exec-adress>`** – status, visas på startskärmen.

```json
{ "status": "ok", "count": 12, "total": 28 }
```

**`POST <exec-adress>`** – spara en mätning.

Förfrågan:

```json
{ "id": "3f0c…", "systolic": 132, "diastolic": 84, "pulse": 67 }
```

Svar:

| `status` | Betydelse | Övriga fält |
|---|---|---|
| `success` | Sparad (eller redan sparad med samma `id`) | `count` = mätningens nummer, `total` |
| `full` | Serien är full, inget sparat | `count`, `total` |
| `error` | Något gick fel | `message` |

`total` styr seriens längd i appen. Saknas det används 28.

#### `id` och dubbletter

Appen ger varje mätning ett unikt `id` och skickar samma `id` igen om man
trycker **Spara** en gång till efter ett fel. Om skriptet hann spara men
svaret aldrig kom fram (Apps Script kan vara långsamt) ska skriptet känna igen
`id` och svara `success` utan att lägga till en ny rad. Annars blir mätningen
dubbel. Ett äldre skript som ignorerar `id` fungerar fortfarande, men har inte
detta skydd.

### Exempel på skript

```javascript
const SHEET_NAME = 'Aktuell mätserie';
const TOTAL = 28;
const HEADER_ROWS = 1;
const ID_COLUMN = 5; // E

function doGet() {
  try {
    return json({ status: 'ok', count: countRows(sheet()), total: TOTAL });
  } catch (err) {
    return json({ status: 'error', message: String(err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000); // två sparningar samtidigt får inte räkna fel
  try {
    const d = JSON.parse(e.postData.contents);
    const sh = sheet();
    const count = countRows(sh);

    // Redan sparad? Svara som om det lyckades, med mätningens nummer.
    if (d.id && count > 0) {
      const hit = sh.getRange(HEADER_ROWS + 1, ID_COLUMN, count, 1)
        .createTextFinder(String(d.id)).matchEntireCell(true).findNext();
      if (hit) return json({ status: 'success', count: hit.getRow() - HEADER_ROWS, total: TOTAL });
    }

    if (count >= TOTAL) return json({ status: 'full', count: count, total: TOTAL });

    const s = d.systolic, di = d.diastolic, p = d.pulse;
    if (![s, di, p].every(Number.isInteger) || s <= di) {
      return json({ status: 'error', message: 'ogiltiga värden' });
    }

    sh.appendRow([new Date(), s, di, p, d.id || '']);
    return json({ status: 'success', count: count + 1, total: TOTAL });
  } catch (err) {
    return json({ status: 'error', message: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function sheet() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
  if (!sh) throw new Error('bladet "' + SHEET_NAME + '" saknas');
  return sh;
}

function countRows(sh) {
  return Math.max(0, sh.getLastRow() - HEADER_ROWS);
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
```

### Publicera skriptet

1. **Distribuera → Ny distribution → Typ: Webbapp.**
2. *Kör som:* **Jag**. *Vem har åtkomst:* **Alla**. Det krävs för att appen
   ska nå skriptet utan inloggning, så adressen ska hållas hemlig.
3. Kopiera adressen som slutar på `/exec` och klistra in den under ⚙ i appen.

När skriptet ändras måste man skapa en ny version av distributionen
(**Distribuera → Hantera distributioner → Redigera → Ny version**). Då behålls
samma `/exec`-adress.
