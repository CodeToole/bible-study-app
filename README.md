# Bible Study App

A pure web app for reading the King James Version, saving personal highlights and notes, and building teacher presentation schedules. Built with React, TypeScript, Vite, Firebase Authentication (Google), Cloud Firestore, and Firebase Hosting.

This repository is separate from `CodeToole/bible-study-flutter`. The KJV text is the same file used there, copied unchanged to `public/data/kjv.json`.

## Features

- Google sign-in.
- **Study Mode** for every signed-in user: book and chapter navigation grouped by Old and New Testament, previous/next chapter, search within the KJV text, click-and-drag multi-verse selection (also single click and Shift+click), highlights, notes, and a Study Notes & Commentary workspace with scripture parsing, Parsed Scripture Previews, Podium Mode, PDF, Share, and Copy.
- **Teach Mode** for teachers: invite-code or custom-claim gate, schedules, scripture slides taken from the KJV file, historical or teaching-note slides, reordering, stage preview, and a full-screen presentation view.
- Highlights, notes, and schedules are stored per user in Cloud Firestore.
- **Study Mode bookmarks:** bookmark a selected verse or range from the selection toolbar. Bookmarked verses show a small gold bookmark by the verse number, and the **Bookmarks** button opens a list for jumping to or removing entries. Guests save bookmarks on the device (`localStorage`); signed-in users save them in `users/{uid}/bookmarks`, and guest bookmarks on the device are merged into the account on sign-in.
- **24 highlight colors:** the original 12 colors plus red, peach, gold, olive, mint, aqua, cyan, sky, violet, magenta, fuchsia, and slate.
- **Verse sharing:** **Share** in the selection toolbar creates a link such as `/bible/PRO.27.17` or `/bible/PRO.27.17-19` (USFM book codes). Opening the link goes straight to that passage in Study Mode and selects it, for guests and signed-in users. The share dialog offers Copy link, Copy verse text, and the device share sheet where available.

## Prerequisites

- Node.js 20 or newer
- A Google account
- Firebase CLI, for deploying rules and hosting: `npm install -g firebase-tools`
- The Firebase project `bible-study-app-74105`, with Google sign-in already enabled

## Setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

The dev server prints a local URL, usually `http://localhost:5173`.

### Environment variables

`.env.example` lists the `VITE_FIREBASE_*` client config and `VITE_TEACHER_INVITE_CODE`. Copy it to `.env.local` if you want to override values. `.env.local` is gitignored.

If those variables are not set, `src/config/firebase.ts` uses the public web client config for `bible-study-app-74105`, so the app runs without a local env file. Firebase web config identifies the project in the browser. It is not a private server key. Access to data is controlled by Authentication and `firestore.rules`.

Add your local and hosted domains under Firebase Authentication → Settings → Authorized domains if Google sign-in reports an unauthorized domain.

## KJV text

`public/data/kjv.json` is served as a static file and fetched at runtime, so it is not bundled into the JavaScript. Firebase Hosting sends a long cache header for `/data/kjv.json`.

The file shape is:

```json
{
  "metadata": { "name": "Authorized King James Version", "shortname": "KJV" },
  "verses": [
    { "book_name": "Genesis", "book": 1, "chapter": 1, "verse": 1, "text": "..." }
  ]
}
```

The source text includes paragraph marks (`¶`), brackets around supplied words (`[was]`), and red-letter markers (`‹ ›`) around the words of Christ. The app keeps the stored text and renders those markers as formatting.

Check the parser with:

```bash
npm run verify:kjv
```

## Firestore rules

The database starts locked. Deploy the rules in this repo so each signed-in user can read and write only `users/{their uid}` and that user's `highlights`, `notes`, `commentaries`, `schedules`, and `bookmarks` subcollections. Everything else stays denied.

```bash
firebase login
firebase deploy --only firestore:rules
```

If rules are still locked, the app shows a banner that says Firestore denied the request and reminds you to deploy `firestore.rules`.

## Build and deploy hosting

```bash
npm run build
firebase deploy --only hosting
```

`firebase.json` serves the `dist` folder, rewrites unknown paths to `index.html` for the single-page app, and is tied to project `bible-study-app-74105` in `.firebaserc`.

## Teach Mode access

Teach Mode unlocks when either of these is true:

1. The signed-in user's Firebase ID token has the custom claim `teacher === true`.
2. The user enters the teacher invite code. The code is `VITE_TEACHER_INVITE_CODE`, or `TEACH-2026` if that variable is not set. A successful unlock is saved on `users/{uid}` as `teacherUnlocked: true`, and also in session storage if Firestore cannot be written.

The invite code is a starter gate for the free Spark plan. It is included in the browser bundle, so it is a convenience lock, not strong security. Change the placeholder before sharing the app widely. Custom claims are the stronger option later, and setting them requires the Firebase Admin SDK on a trusted server or your own machine. This app does not set custom claims.

## Project layout

```text
public/data/kjv.json          KJV source text
src/config/firebase.ts        Firebase app, Auth, and Firestore
src/types/                    Bible, study, and teach types
src/services/                 KJV loading, Firestore reads and writes
src/hooks/                    Auth context and Bible loading
src/components/               Header, sign-in, shared display
src/features/study/           Study Mode and verse selection
src/features/teach/           Teach Mode, gate, presentation
firestore.rules               Per-user Firestore access
firebase.json                 Hosting and Firestore config
```

## Spark plan

The app uses Authentication, Firestore, and Hosting only. It does not use Cloud Functions, Cloud Storage uploads, or other paid Firebase products. Keep usage within the free Spark quotas.
