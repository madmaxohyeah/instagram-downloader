# Photo & Video Downloader for Instagram

A Firefox extension that saves photos, videos, reels, stories, highlights and profile pictures from Instagram with one click, in the largest size Instagram offers.

Not affiliated with Instagram or Meta.

## How to use

Open [instagram.com](https://www.instagram.com) while logged in and **hover over a photo or video**. A **Download** button appears in its top-left corner.

| Where | What gets saved |
|---|---|
| Feed (ads included), opened post, reel | The photo or video you are pointing at |
| Post with several slides | **Download**: the current slide. **All**: every slide |
| Profile grid, Explore | The whole post |
| Story, highlight | The story you are viewing |
| Profile page | The profile picture (hover over it) |

Files go to `Downloads/Instagram/`, named like `natgeo_2025-12-12_10-00-00_3791045563830416397.jpg`. The button turns green when the download starts, or red with the reason when it can't (for example "Log in to Instagram to download.").

**Videos get Firefox's own controls** while the mouse is over them: pause, seek, volume and full screen. Instagram's captions, names and buttons stay clickable, and on stories the reply box moves up to make room.

## Settings

In `about:addons`, open **Photo & Video Downloader for Instagram** and click **Preferences**.

- **File name**, with these placeholders:

  | Placeholder | Becomes |
  |---|---|
  | `{username}` | The account that posted |
  | `{date}`, `{time}` | When it was posted, in your local time (`2025-12-12`, `10-00-00`) |
  | `{code}` | The post's code from its address (`/p/<code>/`) |
  | `{id}` | The photo's or video's unique number |
  | `{index}` | The slide number (empty for single posts) |

- **Folder** inside your downloads folder. Leave it empty to save straight into the downloads folder.
- **Show Firefox's video controls.** On by default. Turn it off to get Instagram's own tap-to-mute back.

## Install

- **From Mozilla Add-ons**: click *Add to Firefox* on the add-on's page.
- **To try it out**: open `about:debugging#/runtime/this-firefox`, click *Load Temporary Add-on* and pick `src/manifest.json`. Firefox removes it again when it restarts.

Needs Firefox 140 or newer on a desktop computer.

## Privacy

When you click Download, the extension asks `www.instagram.com` for the media's details using your existing login, then downloads the files from Instagram's media servers with Firefox's download manager. Your settings stay in Firefox. There are no analytics, ads or servers of its own.

## Development

No build step, no runtime dependencies: `src/` is what ships. Development needs Node.js 22+, Firefox and `openssl`.

```sh
npm install      # installs web-ext, Mozilla's extension tool
npm start        # opens Firefox with the extension loaded
npm test         # runs the extension in headless Firefox against a local fake Instagram
npm run lint     # Mozilla's add-on checks
npm run build    # creates dist/photo-video-downloader-for-instagram-<version>.zip
```

Set `FIREFOX` to the Firefox executable if `npm test` can't find it.

Where the media details come from (check these first if downloads break after an Instagram update; the error shows Instagram's reason or the request that failed):

- **Posts, reels, and stories with an id in the address**: `/api/v1/media/<id>/info/`. A post's id is its code from the address, decoded from base 64.
- **Highlights**: `/api/v1/feed/reels_media/?reel_ids=highlight:<id>`.
- **Stories without an id in the address, and profile pictures**: the JSON Instagram embeds in its pages.
- **Ads**, which don't link to their post: videos by the id Instagram's video player keeps in its React props (`videoFBID`), pictures in the largest size the page shows.

## Publishing on Mozilla Add-ons

1. Raise `version` in `src/manifest.json`.
2. Run `npm run lint`, `npm test` and `npm run build`.
3. Upload the zip from `dist/` at [addons.mozilla.org/developers](https://addons.mozilla.org/developers/). Choose Firefox only, not Firefox for Android: the button needs a mouse.
4. Copy the listing texts from [LISTING.md](LISTING.md) and the reviewer notes from [STORE.md](STORE.md). No source upload is needed, as nothing is minified or bundled.

## License

[MIT](LICENSE)
