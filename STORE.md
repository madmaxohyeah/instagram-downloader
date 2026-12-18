# Mozilla Add-ons listing

Copy these into the fields on addons.mozilla.org (Developer Hub → your add-on → Edit Product Page).

The listing must have **English (US)** text: switch the language selector at the top of the edit page to *English (US)* and fill in the English fields, then switch to *Deutsch* and fill in the German ones. Without English text, AMO treats the listing as German and English searches rank it low.

## Name (max. 50 characters)

- English: `Video Downloader for Instagram – Reels & Stories`
- German: `Video Downloader für Instagram – Reels & Stories`

## Add-on URL (slug)

`downloader-for-instagram-media` is fine. The slug barely affects search; the name, summary and description do.

## Summary (max. 250 characters)

English:

```
Download Instagram videos, reels, photos, stories and highlights in the best available quality with one click. Works on today's Instagram. Adds Firefox video controls: pause, seek, volume, full screen.
```

German:

```
Lade Videos, Reels, Fotos, Stories und Highlights von Instagram mit einem Klick in bester verfügbarer Qualität herunter. Funktioniert mit dem aktuellen Instagram. Dazu Firefox-Videosteuerung: Pause, Spulen, Lautstärke, Vollbild.
```

## Description

English:

```
Save any photo or video from Instagram with one click. Hover over it, click Download, done.

Many Instagram downloaders stopped working when Instagram changed its website. This one is built for the current Instagram and is actively maintained. If something breaks, report it on GitHub and it gets fixed.

WHAT YOU CAN DOWNLOAD
• Videos and reels, in the highest resolution Instagram serves
• Photos in the largest size available
• Posts with several slides: the current slide, or all slides at once
• Stories and highlights
• Posts in your feed, including ads
• Profile pictures in full size

HOW IT WORKS
1. Open instagram.com and log in.
2. Hover over a photo or video. A Download button appears in its top-left corner.
3. Click it. The file goes straight to your Downloads folder.

FIREFOX VIDEO CONTROLS
Instagram's videos have no timeline. While your mouse is over a video, this add-on gives it Firefox's own controls: pause, seek, volume and full screen. You can turn this off in the settings.

YOUR FILE NAMES, YOUR FOLDER
Choose how files are named (account, date, time, post code, slide number) and which folder inside your Downloads they go to.

PRIVATE
No tracking, no ads, no accounts, no servers of its own. The add-on only talks to instagram.com, with your existing login, and saves files with Firefox's download manager. The code is open source.

Please only download content you have the right to use.

Not affiliated with, endorsed by or sponsored by Instagram or Meta.
```

German:

```
Speichere jedes Foto und Video von Instagram mit einem Klick. Maus darüber, auf Download klicken, fertig.

Viele Instagram-Downloader funktionieren nicht mehr, seit Instagram seine Website umgebaut hat. Dieser ist für das aktuelle Instagram gebaut und wird aktiv gepflegt. Wenn etwas nicht klappt, melde es auf GitHub, und es wird behoben.

DAS KANNST DU HERUNTERLADEN
• Videos und Reels in der höchsten Auflösung, die Instagram liefert
• Fotos in der größten verfügbaren Größe
• Beiträge mit mehreren Bildern: das aktuelle Bild oder alle auf einmal
• Stories und Highlights
• Beiträge im Feed, auch Werbung
• Profilbilder in voller Größe

SO GEHT'S
1. Öffne instagram.com und melde dich an.
2. Fahre mit der Maus über ein Foto oder Video. Oben links erscheint ein Download-Knopf.
3. Klicke darauf. Die Datei landet direkt in deinem Download-Ordner.

FIREFOX-VIDEOSTEUERUNG
Instagram-Videos haben keine Zeitleiste. Solange die Maus über einem Video ist, bekommt es die Steuerung von Firefox: Pause, Spulen, Lautstärke und Vollbild. Das lässt sich in den Einstellungen abschalten.

DEINE DATEINAMEN, DEIN ORDNER
Lege fest, wie die Dateien heißen (Konto, Datum, Uhrzeit, Beitragscode, Bildnummer) und in welchen Ordner in deinen Downloads sie kommen.

PRIVAT
Kein Tracking, keine Werbung, kein Konto, keine eigenen Server. Die Erweiterung spricht nur mit instagram.com, mit deiner bestehenden Anmeldung, und speichert Dateien über den Download-Manager von Firefox. Der Code ist Open Source.

Bitte lade nur Inhalte herunter, die du verwenden darfst.

Nicht mit Instagram oder Meta verbunden, nicht von ihnen unterstützt oder gesponsert.
```

## Release notes for 1.0.1

- English: `New icon and name. The add-on's name and description now also appear in German.`
- German: `Neues Symbol und neuer Name. Name und Beschreibung der Erweiterung gibt es jetzt auch auf Deutsch.`

## Categories (up to 3)

Download Management; Photos, Music & Videos; Social & Communication

## Tags (from AMO's fixed list)

download, video downloader, social media

## Icon

Upload `src/icons/icon-128.png` under *Images → Icon*. AMO doesn't take the icon from the add-on file, so without this the listing shows the grey placeholder.

## Screenshots

At least three, 1280 × 800: the Download button on a post, a story with Firefox's video controls, and the settings page.

## Homepage, support site

- Homepage: https://github.com/madmaxohyeah/instagram-downloader
- Support site: https://github.com/madmaxohyeah/instagram-downloader/issues

## License

MIT License

## Privacy policy

None. The add-on collects no data (`data_collection_permissions: none`). It only talks to instagram.com in the user's own session.

## Notes to reviewer

```
Plain JavaScript: no build step, minification, bundled libraries or remote code. The uploaded files are the source (also on https://github.com/madmaxohyeah/instagram-downloader).

- content.js runs on www.instagram.com only. Hovering a photo or video shows a button. On click it requests the media's details from Instagram's own web API (same origin, the user's session): /api/v1/media/<id>/info/ and /api/v1/feed/reels_media/.
- For private posts with long codes it fetches /p/<code>/ and reads the media id with a regular expression. For stories and profile pictures it may fetch the current page again and parse it with DOMParser; only JSON script tags are read with JSON.parse. Nothing is inserted or executed.
- For video ads (no link to their post) it reads the media id from the props of Instagram's video player through wrappedJSObject. Only a decimal id is accepted; no page functions are called and nothing is written. Picture ads use the largest URL from the page's srcset.
- The one innerHTML assignment sets a constant template (the button) in the extension's own shadow root. Messages use textContent. Only trusted clicks (event.isTrusted) start a download.
- While the mouse is over a video, it sets the video's controls and changes pointer-events (and opacity in the control bar area) on Instagram's overlay layers. A row covering the control bar (the story reply box) is moved up with CSS translate. Everything is restored when the mouse leaves.
- background.js saves files with downloads.download and only accepts https URLs on *.cdninstagram.com and *.fbcdn.net, checked for all files before the first download.
- Permissions: downloads (save files), storage (three settings: file name, folder, video controls), host permission for www.instagram.com (content script and API).

Testing: log in to Instagram with the test account below, open the feed, a post, a reel or a story, and hover over the media. Logged out, a click shows "Log in to Instagram to download."

Test account: <username> / <password>
If Instagram asks for a confirmation code, please contact me and I'll send it right away.
```
