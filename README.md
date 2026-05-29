# SignSnap

A free document signing app for the phone. The signing core of CamScanner and Acrobat, nothing else. Open a PDF or a photo, draw your signature once, drop it on the page, then share the flattened PDF. Everything runs in the browser on the device, so no document is ever uploaded and there is no account.

## What it does (phase 1)

* Open a PDF, or pick a photo and it becomes a one page PDF
* Draw your signature once, it is saved on the device for reuse
* Drop signature, free text, and today's date, drag to place, pull the corner to resize
* Multi page documents, page by page
* Export a flattened signed PDF, then Share or Download

## Tech

* `pdf.js` renders pages to a canvas for viewing
* `signature_pad` captures the ink as a transparent PNG
* `pdf-lib` burns the signature, text, and date into the PDF on export
* Installable PWA, app shell and libraries cached by `sw.js` for offline use
* Zero build step, plain HTML, CSS, and JS

## Run it locally

From this folder:

```
python3 -m http.server 5173
```

Then open `http://localhost:5173` on the Mac.

To test on the phone over the same WiFi, find the Mac IP and open `http://THAT_IP:5173` on the phone. Note: the install to home screen and offline cache need HTTPS, so for the real installable app, deploy it (next section). Over plain WiFi HTTP the signing still works, only install and offline are off.

## Deploy free, with HTTPS, for a real install link

Any static host works since there is no backend:

* Netlify Drop: drag this folder onto https://app.netlify.com/drop, get an HTTPS link in seconds
* GitHub Pages: push this folder to a repo, enable Pages on the branch
* Cloudflare Pages: connect the repo, framework preset None

Open the HTTPS link on the S23, then Chrome menu, Add to Home screen. It launches full screen like a native app.

## Roadmap

* Phase 2 candidates: send a document to other people to sign back, camera edge detection and auto crop like CamScanner, typed signature fonts, initials stamp, multiple saved signatures, page rotation handling
* Native wrap: the same code wraps into a real Play Store and App Store build with Capacitor when a store listing is wanted

## Known limits in phase 1

* Page rotation other than zero is not yet compensated on export
* HEIC photos from iPhone are not decoded by the browser, use JPEG or PNG
* Text uses Helvetica only
