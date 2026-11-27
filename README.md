# Järnkoll

Personlig styrketräningsapp byggd kring 5x5-metoden – med koll på allt så att du inte missar något.

- **Pass A/B** (knäböj, bänkpress, rodd / knäböj, militärpress, marklyft) med automatisk viktökning och sänkning (−10 % efter tre missade pass i rad).
- **Ett tryck per set**, vilotimer som startar av sig själv, uppvärmningsset och skivkalkylator.
- **Koll-listan**: påminner om lång ledighet, stagnation, byte till 3x5, vägning, mått, bilder och backup.
- **Extraövningar** (valfria) med dubbel progression.
- **Kropp**: viktrend (7-dagarssnitt), måttband, progressbilder, fettprocent som trend med osäkerhet.
- **Xiaomi Body Composition Scale S400**: läses direkt via Bluetooth i webbversionen (Chrome på Android), eller automatiskt via Health Connect i Android-appen (t.ex. med ScaleLauncher).
- **Integritet**: all data stannar på telefonen. Inget konto, ingen server, inga analysverktyg. Export till JSON/CSV.

## Installera

**Android-app (rekommenderas):** ladda ner `Jarnkoll.apk` från [senaste versionen](../../releases/latest) på telefonen och installera (tillåt installation från webbläsaren).

**Webbapp:** öppna GitHub Pages-adressen i Chrome och välj *Lägg till på startskärmen*.

## Utveckling

```bash
npm install
npm test          # logik + vågens protokoll (riktiga S400-paket)
npm run build     # bygger www/
npm run android   # build + cap sync android
```

Vågens protokoll (MiBeacon v5, AES-CCM) följer det öppna biblioteket [xiaomi-ble](https://github.com/Bluetooth-Devices/xiaomi-ble) (MIT).

Signeringsnyckeln i `android/app/jarnkoll.keystore` är en enkel nyckel för personligt bruk så att nya versioner kan installeras ovanpå gamla.
