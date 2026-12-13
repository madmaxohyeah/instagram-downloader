# Mozilla Add-ons listing

Copy these into the fields on addons.mozilla.org when submitting.

## Name

Downloader for Instagram

## Summary

Save photos, videos, reels, stories, highlights and profile pictures from Instagram with one click, in the largest size available. Adds Firefox's video controls.

## Description

Hover over a photo or video on Instagram and click Download.

What you can save:
- Photos and videos from your feed (ads included), posts and reels
- One slide of a multi-photo post, or all of them at once
- Stories and highlights
- Profile pictures

You get the largest photo and the highest-resolution video Instagram serves.

While your mouse is over a video, it gets Firefox's own controls: pause, seek, volume and full screen. You can turn this off in Preferences.

Choose the file names (account, date, time, post code, slide number) and the folder in Preferences.

The extension only talks to instagram.com, with your existing login, and saves files with Firefox's download manager. No analytics, no ads, no servers of its own.

Please only download content you have the right to use.

Not affiliated with, endorsed by or sponsored by Instagram or Meta.

## Categories

Download Management; Photos, Music & Videos

## Tags

Pick from AMO's list, for example: download, photos, video.

## Homepage and support site

https://github.com/madmaxohyeah/instagram-downloader
https://github.com/madmaxohyeah/instagram-downloader/issues

## License

MIT License

## Privacy policy

Not needed: the add-on collects no data (`data_collection_permissions: none`). It only talks to instagram.com in the user's own session.

## Notes to reviewer

- Plain JavaScript, no build step, no minification, no bundled libraries, no remote code. The uploaded files are the source.
- `content.js` runs on www.instagram.com only. When the user hovers over a photo or video, it shows a button. On click, it requests the media's details from Instagram's own web API (same origin, the user's session): `/api/v1/media/<id>/info/` and `/api/v1/feed/reels_media/`.
- For private posts with long codes, it fetches the post page `/p/<code>/` and reads the media id with a regular expression. For stories and profile pictures, it may fetch the current page again and parse it with `DOMParser`; only JSON script tags are read with `JSON.parse`. Nothing is inserted or executed.
- For video ads, which have no link to their post, it reads the media id from the props of Instagram's video player through `wrappedJSObject`. Only a decimal id is accepted; no page functions are called and nothing is written. Picture ads and fallback profile pictures use the largest URL from the page's `srcset`.
- The one `innerHTML` assignment sets a constant template (the button) in the extension's own shadow root. Messages use `textContent`. Only trusted clicks (`event.isTrusted`) start a download.
- While the mouse is over a video, `content.js` sets the video's `controls` and changes `pointer-events` (and `opacity` in the control bar area) on the layers Instagram draws over it. A row still covering the control bar (the reply box on stories) is moved up with the CSS `translate` property, which changes no layout. Everything is restored when the mouse leaves.
- `background.js` saves the media with `downloads.download`. It only accepts https URLs on Instagram's media servers (`*.cdninstagram.com`, `*.fbcdn.net`), checked for all files before the first download.
- Permissions: `downloads` to save files, `storage` for the three settings (file name, folder, video controls), host permission for `www.instagram.com` to run the content script and call the API.
- Testing needs an Instagram account: log in, open any post and hover over the photo. Logged out, the button still appears and a click shows "Log in to Instagram to download."
