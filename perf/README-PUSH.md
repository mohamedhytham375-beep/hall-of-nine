# How to publish the perf/ folder (no experience needed)

The folder is a complete copy of the hall. Nothing in it touches the live page:
it will live at  https://mohamedhytham375-beep.github.io/hall-of-nine/perf/

## Way 1 - the website (easiest, nothing to install)

1. Unzip `hall-of-nine-perf.zip`. You get one folder named `perf`.
2. Open https://github.com/mohamedhytham375-beep/hall-of-nine in the browser and sign in.
3. Click **Add file** (top right) then **Upload files**.
4. Drag the whole `perf` folder from your computer into the box. Wait until every file
   shows in the list (it is about 40 files; if the page says the upload is too big, use Way 2).
5. Type a message like `perf: adaptive quality prototype` and click **Commit changes**.
6. Wait one minute, then open https://mohamedhytham375-beep.github.io/hall-of-nine/perf/

## Way 2 - git from the laptop (copy the commands exactly)

Check git is installed first. In the black window (cmd):

    git --version

If it answers with a version number, continue. If it says it is not recognised, install
Git for Windows from https://git-scm.com/download/win (all defaults), close cmd, open it
again, and run `git --version` once more.

Then, one line at a time:

    cd %USERPROFILE%\Desktop
    git clone https://github.com/mohamedhytham375-beep/hall-of-nine.git hall-of-nine

Now copy the unzipped `perf` folder into `C:\Users\<your name>\Desktop\hall-of-nine\`
(open the folder in Explorer and paste it inside, next to `index.html` and `hall.js`).

Then:

    cd %USERPROFILE%\Desktop\hall-of-nine
    git add perf
    git status
    git commit -m "perf: adaptive quality prototype (L0-L3, hud, q pin)"
    git push

`git status` must list the perf files in green before you commit. If it lists nothing,
the folder went into the wrong place - put it directly inside `hall-of-nine`.

When `git push` asks for a username and password: username is
`mohamedhytham375-beep`, and the password is your GitHub personal access token
(not your account password - GitHub stopped accepting account passwords for git).
If a GitHub sign-in window pops up instead, just sign in there.

## After it is up

* Normal page:  https://mohamedhytham375-beep.github.io/hall-of-nine/perf/
* With the meter: https://mohamedhytham375-beep.github.io/hall-of-nine/perf/?hud=1
* Pin a level:   .../perf/?q=0  (0 = full, 1 = dpr1, 2 = bloom half, 3 = lean)
* Both:          .../perf/?hud=1&q=2

To remove it later: delete the `perf` folder on GitHub (open the folder, then
**Add file -> Delete files** or the trash icon on each file), commit, done.
