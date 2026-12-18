# Mozilla Add-ons: submission notes

The name, summary, description, release notes, categories, tags and links for every language are in [LISTING.md](LISTING.md). This file has the rest.

## Add-on URL (slug)

`downloader-for-instagram-media` is fine. The slug barely affects search; the name, summary and description do.

## Icon

Upload `src/icons/icon-128.png` under *Images → Icon*. AMO doesn't take the icon from the add-on file, so without this the listing shows the grey placeholder.

## Screenshots

Four to six at 1280 × 800, each with a caption (captions are searchable text): the Download button on a photo, the "All" button on a carousel, a story or reel download, Firefox's video controls on a video, the settings page, and the Downloads folder with the saved files. Use posts you have the rights to, such as your own.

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
