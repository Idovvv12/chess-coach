# Chess Coach

An offline chess coach for Android and PC. It plays at your level, explains your moves, reviews your games, finds weak spots and builds puzzles from your own mistakes.

**Android:** open [Chess-Coach.apk](https://github.com/Idovvv12/chess-coach/releases/latest/download/Chess-Coach.apk) on your phone and install it. It keeps itself up to date.

**PC:** with Node.js 22+ and Chrome or Edge, run `node scripts/serve.mjs --app`.

## Develop

    npm install
    npm test
    sh scripts/build.sh release   # needs Android Studio and your own signing key
    node scripts/release.mjs      # test, sign and publish an update

## Credits

Licensed under GPL-3.0 (see LICENSE). Built with [Stockfish.js](https://github.com/nmrugg/stockfish.js) (GPL-3.0), [chessground](https://github.com/lichess-org/chessground) (GPL-3.0), [chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause), [Capacitor](https://capacitorjs.com) (MIT) and the Nunito font (OFL). Puzzles and opening names come from [Lichess](https://database.lichess.org) (CC0).
