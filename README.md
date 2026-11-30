# Savings jars

A phone app for small wins. Skip a cab, cook at home, and drop the money you saved into a jar for the thing you want. Each jar fills as you get closer.

**Live at [save.visalan.me](https://save.visalan.me).** Open it in Chrome on an Android phone and add it to your home screen.

<p align="center">
  <img src=".github/screenshot.jpg" alt="Three jars on a shelf, Bike, Phone and Goa trip, each filled to its saved share. Below them sit brass coin buttons and a button that reads Drop ₹350 into Bike." width="320">
</p>

## What it does

Every goal is a glass jar on a shelf. Pick a jar, tap a coin, and the jar fills to its share of the target. The four coins learn the amounts you use most, and the reason field suggests the reasons you typed before. Logging a saving takes two taps.

When a jar reaches its target it says "Goal reached". Mark it bought and it moves to the archive with its history. Any saving or jar can be edited or deleted, and every delete gives you five seconds to undo.

## Your data stays on your phone

There is no account, no server and no sync. The app keeps everything in the browser's local storage and works offline after the first visit. The host serves code and nothing else.

That means a lost phone is lost data, so the app has a backup button that writes one file with every jar and saving. Restore checks every jar and saving in the file before it touches anything, shows you what it holds, and can be undone for five seconds. After 30 days without a backup, a small reminder appears.

## How it's built

Plain HTML, CSS and JavaScript. No framework, no build step and no npm packages, so the files in this repo are the files the phone runs.

- `src/core.js` holds the money logic as pure functions. Amounts are whole rupees, so no floating point ever touches a balance.
- `src/store.js` loads, saves and validates the data, and moves a corrupt copy aside instead of deleting it.
- `src/app.js` draws the screen and handles taps.
- `sw.js` is the service worker. It opens the app from cache first, then refreshes the files in the background so updates still arrive.

## Tests

The tests use Node's built-in test runner. Nothing to install.

```sh
npm test          # money logic, storage and icons
npm run test:e2e  # the whole app in headless Edge or Chrome
```

The end-to-end tests drive a real browser over the DevTools protocol. They log savings, edit and delete jars, run a backup and restore, and check that the app installs and opens with the server gone. A few guard the details: jar labels keep 4.5:1 contrast on every colour, and a jar named with HTML shows as text instead of running. If Edge or Chrome is not in the usual place, set `BROWSER_PATH`.

## Run it locally

Serve the folder with any static server, then open http://localhost:8000:

```sh
python -m http.server 8000
```

A service worker needs `localhost` or HTTPS, so opening `index.html` straight from disk will not install.
