# Purvank

A dress rehearsal for entrance exams: hall ticket, secure mock, Mark Leak Report, 7-day repair plan and Mock CAP seat practice, with an admin panel and a college dashboard.

## Run it on your computer

Needs Node.js 22 or newer. No database to install.

    npm install
    npm start

Open http://localhost:3000 and sign in as `admin@purvank.local` with password `admin12345`. Data is kept in memory and disappears when you stop it. Set `PGLITE_DIR=./data` to keep it.

Run the tests with `npm test`.

## Put it online with Render

1. In Render choose **New > Blueprint** and select this repository. `render.yaml` creates the web service and database.
2. Type your email for `ADMIN_EMAIL` and `CONTACT_EMAIL`.
3. After the first deploy, open the service's **Environment** page and copy `ADMIN_PASSWORD`. Sign in, set your own password, then turn on two-step login.

Free plans are for trials. The web service sleeps after 15 idle minutes and takes about a minute to wake. **A free Render database expires 30 days after it is created**, with 14 more days to upgrade before it is deleted. Before real students use it, move to a paid database and web service.

## What the admin can do

- **Exam patterns:** add any exam with timed sections, subjects, marks, number-answer questions and negative marking.
- **Mock tests:** one paper for all, or a different random paper for each student. Results can show at once, after closing, or only when declared.
- **Results:** live monitor, merit list, declare and notify, Excel, print or save as PDF.
- **Reports:** accuracy by subject and chapter, why marks are lost, hardest questions.
- **Plans and payments:** Exam Pass and All Exams, paid to your own UPI ID and approved by hand. Off by default, so everything is free until you turn it on.

## Upload a question paper

**Upload paper** in the admin panel reads Excel, CSV, Word, PDF, text files and pasted questions. You check every question before it is saved. The template on that page gives the most reliable result. Type formulas between `$` signs, for example `$x^2 + 1$`. Write `Answer: A, C` for more than one correct option, or leave out the options and write `Answer: 9.8 ± 0.1` for a number answer.

## Android app

`android/` is a small app that opens the live site, blocks screenshots during exams, and handles uploads and downloads. Because it shows the live site, a website update reaches the app without a new APK. Rebuild with `android/build.sh` only when the app shell itself changes, and raise `versionCode` first. The signing key is not in this repository and must stay private.

## Settings

| Name | Meaning |
|---|---|
| `DATABASE_URL` | Postgres address. Required online |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | First admin account, used only when no admin exists |
| `BREVO_API_KEY`, `MAIL_FROM` | Turns on email confirmation and forgotten-password codes, sent through a Brevo account. `MAIL_FROM` must be a sender verified there |
| `ADMIN_RESET` | Only if you are locked out: any new word resets the `ADMIN_EMAIL` account to `ADMIN_PASSWORD`, once |
| `CONTACT_EMAIL` | Shown on the privacy and sign-in pages |

## Not included yet

- SMS codes for sign-in, which need a paid SMS provider and DLT registration. Without email codes, admins reset forgotten passwords.
- Automatic card or UPI payments through a payment gateway. Payments are matched by hand.
- AI analysis, adaptive difficulty, all-India ranking and a full Marathi or Hindi interface.
- A locked desktop exam app. A browser cannot stop a second phone from photographing the screen.
- The parent consent step checks the parent's mobile number against the one the student typed. It does not prove identity. Get legal advice on verifiable consent under the DPDP Act before launch.
- The starter questions are original. Have a subject teacher check them.
