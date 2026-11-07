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

Skriptet är appens "server". Koden finns i [`apps-script/Kod.js`](apps-script/Kod.js)
och klistras in i kalkylarkets Apps Script-projekt (**Tillägg → Apps Script**).
Ändringar görs i repot och kopieras sedan dit.

### Kalkylarket

Fliken **`Aktuell mätserie`** har en rubrikrad (rad 1) och sedan en rad per
mätning:

| A: Timestamp | B: Sys | C: Dia | D: Puls | E: Mätning | F: Id |
|---|---|---|---|---|---|

- **Timestamp** sätts av skriptet i svensk tid, som text `yyyy-MM-dd HH:mm`,
  så att den ser likadan ut oavsett kalkylarkets tidszon.
- **Mätning** är 1 eller 2. Blir 2 om föregående rad var mätning 1 och togs
  högst 15 minuter tidigare (`PAIR_WINDOW_MIN`). Annars 1.
- **Id** är appens unika id för mätningen (se nedan). Äldre rader kan sakna det.

En serie är 28 mätningar (`MAX_MEASUREMENTS`, två mätningar morgon och kväll i
sju dagar). När den är full arkiverar man den, t.ex. genom att kopiera fliken,
och tömmer dataraderna i "Aktuell mätserie". Rubrikraden ska vara kvar.
Antalet mätningar räknas som antal rader under rubriken, så det får inte ligga
något annat i fliken.

### Gränssnitt

All kommunikation är JSON. Appen skickar POST med `Content-Type: text/plain`
för att slippa en CORS-förfrågan i förväg; skriptet läser kroppen från
`e.postData.contents`.

**`GET <exec-adress>`** – status för startskärmen.

```json
{ "status": "ok", "count": 12, "total": 28 }
```

**`POST <exec-adress>`** – spara en mätning.

```json
{ "id": "3f0c…", "systolic": 132, "diastolic": 84, "pulse": 67 }
```

| `status` | Betydelse | Övriga fält |
|---|---|---|
| `success` | Sparad, eller redan sparad med samma `id` | `count` = mätningens nummer i serien, `total`, `measurement` (1/2), `duplicate: true` vid omsändning |
| `full` | Serien är full, inget sparat | `count`, `total` |
| `error` | Ogiltiga värden eller annat fel | `message` |

Skriptet kontrollerar själv att värdena är heltal och rimliga (samma gränser
som appen). `total` styr seriens längd i appen; saknas det används 28.

### Dubbletter

Om skriptet hann spara men svaret aldrig kom fram till appen (Apps Script kan
vara långsamt) visar appen "Kunde inte spara … tryck Spara igen". Appen
skickar då samma `id` som förra gången. Skriptet letar efter id:t i kolumn F
och svarar `success` med den redan sparade radens nummer, utan att lägga till
en ny rad. Kontrollen görs före kontrollen av full serie, så att även en
omsändning av sista mätningen lyckas. Ett `LockService`-lås gör att två
samtidiga sparningar inte räknas fel.

### Publicera skriptet

1. Klistra in `apps-script/Kod.js` i Apps Script-projektet och spara.
2. Första gången: **Distribuera → Ny distribution → Typ: Webbapp**.
   *Kör som:* **Jag**. *Vem har åtkomst:* **Alla**. Det krävs för att appen
   ska nå skriptet utan inloggning, så adressen ska hållas hemlig.
   Kopiera adressen som slutar på `/exec` och klistra in den under ⚙ i appen.
3. Vid ändringar: **Distribuera → Hantera distributioner → Redigera →
   Version: Ny version**. Då behålls samma `/exec`-adress. Utan ny version
   körs den gamla koden.
