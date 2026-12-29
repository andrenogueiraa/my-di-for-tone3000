# TONE3000 — Meu DI ("my DI")

A Chrome extension that plays **your own** guitar DIs in the TONE3000 web preview, in place
of the demo clips in the site's "Input" list. Files stay in your browser; nothing is uploaded.

An independent project, not affiliated with TONE3000. The interface and code comments are in
Portuguese. [Leia em português](LEIAME.md).

Proof of concept for [tone-3000/nam-wasm#32](https://github.com/tone-3000/nam-wasm/issues/32).

![The DI picker and the INPUT and OUTPUT knobs on a tone page](docs/pill.png)

## Install

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the repository folder.
4. Click the extension's icon, then **+ Adicionar DIs** to add wav, flac or mp3 files.
   AIFF does not work, because Chrome cannot decode it.

## Use

Open any tone and press Play. Your active DI plays instead of the site's clip. The panel at the
bottom left switches DIs while playing, or goes back to the site's own ("Os do site").

- **INPUT** (−24 to +24 dB) is gain before the model, so it changes the drive.
- **OUTPUT** (−40 to +12 dB) is the listening level, after everything.

Drag, scroll or use the arrow keys. Hold Shift for fine steps; double-click for 0 dB.

## How it works

The site plays its demo clip through an `<audio>` element connected to the NAM engine.

- `principal.js` runs in the page and swaps that element's `src` for a `blob:` URL of your file.
  Reading `src` still returns the URL the site asked for, so the site sees no change.
- The two gains are `GainNode`s placed at each end of the audio graph by wrapping
  `AudioNode.prototype.connect`. The model and its parameters are left alone.
- `ponte.js` reads your DIs from `chrome.storage` and draws the panel.
- `wav.js` converts each file to 48 kHz mono 24-bit WAV, the format of the site's own clips.

It depends on how the site works today. If the demo clips move, update `DI_DO_SITE` in
`principal.js`.

## License

[MIT](LICENSE)
