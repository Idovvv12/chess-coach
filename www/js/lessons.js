// The short lesson that opens each topic. Two cards explain the idea on the board, the last one is played by the learner.
// a: green arrows (your ideas), r: red arrows (danger), sq: marked squares.
// play: the answer (other moves the engine likes also count), any: every accepted answer, safe: any move that loses nothing.
export const LESSONS = {
  hanging: [
    { fen: '6k1/4qppp/8/4N3/8/8/5PPP/6K1 w - - 0 1', r: ['e7e5'], sq: ['e5'], say: 'A piece that nobody protects is called loose. Your knight on e5 is loose, so the queen can take it for free.' },
    { fen: 'rnbqkb1r/ppppppp1/5n1p/8/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 1', a: ['c1g5'], r: ['h6g5'], say: 'Before you let go of a piece, look at the square it lands on. A bishop on g5 looks active here, but the pawn on h6 just takes it.' },
    { fen: '4r1k1/5ppp/8/3p4/4N3/7P/5PP1/6K1 w - - 0 1', r: ['d5e4', 'e8e4'], safe: true, say: 'Your turn. The pawn and the rook both attack your knight. Move it to a square where nothing can take it.' },
  ],
  free: [
    { fen: '6k1/5ppp/8/3n4/8/1B6/5PPP/6K1 w - - 0 1', a: ['b3d5'], sq: ['d5'], say: 'You attack the knight on d5 and nobody protects it. That is a free piece. Look for these on every single turn.' },
    { fen: '6k1/5ppp/4p3/3p4/8/8/3Q1PPP/6K1 w - - 0 1', a: ['d2d5'], r: ['e6d5'], say: 'This one is not free. The pawn on d5 is protected, so your queen would be taken back. Always check who protects it.' },
    { fen: 'r5k1/5ppp/2n5/1p1b4/8/2N3P1/1P3P1P/5BK1 w - - 0 1', play: 'c3d5', say: 'Your turn. One black piece has no protection. Find it and take it.' },
  ],
  fork: [
    { fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', a: ['d5c7'], r: ['c7e8', 'c7a8'], say: 'A fork is one piece attacking two things. From c7 your knight hits the king and the rook. The king must move, so you win the rook.' },
    { fen: '6k1/5ppp/8/2b1n3/8/3PP3/5PPP/6K1 w - - 0 1', a: ['d3d4'], r: ['d4c5', 'd4e5'], say: 'Pawns fork too. From d4 the pawn attacks the bishop and the knight. Only one can run away.' },
    { fen: '3q3k/6pp/8/4N3/8/8/5PPP/6K1 w - - 0 1', play: 'e5f7', sq: ['h8', 'd8'], say: 'Your turn. Find the square where your knight attacks the king and the queen together.' },
  ],
  pin: [
    { fen: '4k3/8/2n5/8/8/3B4/5PPP/6K1 w - - 0 1', a: ['d3b5'], sq: ['c6', 'e8'], say: 'A pin: after your bishop goes to b5, the knight can\'t move, because the king stands behind it on the same line.' },
    { fen: '4k3/8/2n5/1B6/3P4/8/5PPP/6K1 w - - 0 1', a: ['d4d5'], sq: ['c6'], say: 'A pinned piece can\'t run. So attack it again, best with a pawn. After d5 the knight is lost.' },
    { fen: '8/8/8/2k3q1/8/8/5PPP/R5K1 w - - 0 1', play: 'a1a5', sq: ['c5', 'g5'], say: 'A skewer is the reverse: the big piece is in front and must move. Your turn. King and queen stand on one line. Use it.' },
  ],
  discovered: [
    { fen: '7r/ppk5/8/8/3N4/8/1B3PPP/6K1 w - - 0 1', a: ['d4b5'], r: ['b2h8'], say: 'Your bishop looks at the rook on h8, but your own knight is in the way. The knight jumps away with check, and then the bishop takes the rook.' },
    { fen: '6k1/1b3ppp/8/8/4n3/5Q2/5PPP/6K1 w - - 0 1', r: ['e4d2', 'b7f3'], say: 'It works against you too. If the black knight jumps away, the bishop behind it hits your queen. Look at what stands behind a piece.' },
    { fen: '3q2k1/5ppp/8/8/8/3B4/5PPP/3R2K1 w - - 0 1', play: 'd3h7', sq: ['d1', 'd8'], say: 'Your turn. Your rook looks at the queen, but the bishop is in the way. Move the bishop with check, so there is no time to save the queen.' },
  ],
  trapped: [
    { fen: '6k1/pp3ppp/8/8/8/1P6/b1PK1PPP/8 w - - 0 1', a: ['d2c1'], sq: ['a2'], say: 'This bishop took a pawn on a2, and then the pawn on b3 shut the door. The king walks over and takes it. Before you grab something, look for the way out.' },
    { fen: '6k1/5ppp/p7/1pp5/8/1B6/PPP2PPP/6K1 b - - 0 1', a: ['c5c4'], sq: ['b3'], say: 'You are Black here. The pawn goes to c4 and the bishop has no square left. Pawns are the best trappers, because they cost so little.' },
    { fen: '6k1/ppp2ppp/1b6/8/1PP5/P7/5PPP/6K1 w - - 0 1', play: 'c4c5', sq: ['b6'], say: 'Your turn. The bishop on b6 has few squares. Shut the door.' },
  ],
  backRank: [
    { fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', a: ['a1a8'], sq: ['f7', 'g7', 'h7'], say: 'The king is stuck behind its own pawns. One rook on the last rank is checkmate.' },
    { fen: '1r4k1/5ppp/8/8/8/8/R4PPP/6K1 w - - 0 1', a: ['h2h3'], r: ['b8b1'], say: 'Now you are in danger. Black wants to play the rook to b1. The small move h3 gives your king a window to escape.' },
    { fen: '2r3k1/5ppp/8/8/8/8/2Q2PPP/2R3K1 w - - 0 1', play: 'c2c8', say: 'Your turn. Only one rook guards the last rank. Finish the game.' },
  ],
  mate: [
    { fen: '6k1/5p1p/5PpQ/8/8/8/5PPP/6K1 w - - 0 1', a: ['h6g7'], sq: ['f6'], say: 'Most checkmates need a helper. The pawn on f6 protects g7, so your queen can stand right next to the king.' },
    { fen: '7k/8/R7/1R6/8/8/8/6K1 w - - 0 1', a: ['b5b7', 'a6a8'], say: 'Two rooks work like a ladder. One closes the row in front of the king, the other gives the check.' },
    { fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 4', play: 'h5f7', sq: ['f7'], say: 'Your turn. Look at every check you have. One of them ends the game.' },
  ],
  king: [
    { fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', a: ['e1g1'], say: 'A king in the middle gets attacked from every side. Castle in your first ten moves. It hides the king and wakes up a rook.' },
    { fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', r: ['h5f7', 'c4f7'], sq: ['f7'], say: 'You are Black. Before your own plans, ask what checks they have. Here the queen and the bishop both aim at f7, and that is checkmate.' },
    { fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', play: 'g7g6', sq: ['f7'], say: 'Your turn. Stop the checkmate on f7.' },
  ],
  opening: [
    { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', a: ['e2e4', 'g1f3', 'f1c4'], say: 'The opening has three jobs: a pawn in the center, knights and bishops out, and then castle.' },
    { fen: 'rnb1kbnr/ppp1pppp/8/3q4/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3', a: ['b1c3'], r: ['c3d5'], say: 'A queen that comes out early gets chased. Your knight comes out and attacks her, so you win time.' },
    { fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', any: ['g1f3'], no: 'That is playable, but look for a move that does two jobs: bring out a knight and attack the pawn on e5.', say: 'Your turn. Bring out a knight that also attacks something.' },
  ],
  endgame: [
    { fen: '6k1/5ppp/8/3P4/8/8/5PPP/6K1 w - - 0 1', a: ['g1f1', 'f1e2', 'e2d3'], say: 'With the queens gone, nobody can checkmate your king easily. So bring it to the center. It is a strong piece now.' },
    { fen: '6k1/5ppp/8/P7/8/8/5PPP/R5K1 w - - 0 1', a: ['a5a6'], sq: ['a1', 'a8'], say: 'No black pawn can stop this one. It is a passed pawn. Put your rook behind it and push.' },
    { fen: '8/5pk1/6p1/P7/8/8/5PPP/6K1 w - - 0 1', play: 'a5a6', say: 'Your turn. Count: how many moves to a queen, and can the black king get there in time?' },
  ],
  calc: [
    { fen: '3r2k1/5ppp/8/3p4/8/8/3R1PPP/3R2K1 w - - 0 1', a: ['d2d5', 'd1d5'], r: ['d8d5'], say: 'Follow the captures to the end. You take, they take, you take again. Count it up: a rook for a rook, and you keep the extra pawn.' },
    { fen: '3r2k1/5ppp/8/3p4/8/8/3Q1PPP/3R2K1 w - - 0 1', a: ['d2d5'], r: ['d8d5'], say: 'Almost the same, but now the queen would take first. They take her with the rook. Before every move, find their best answer.' },
    { fen: '6k1/1p3ppp/2n5/1B2b3/8/5N2/5PPP/6K1 w - - 0 1', play: 'b5c6', sq: ['e5', 'c6'], say: 'Your turn. The knight on c6 protects the bishop on e5. What happens if the knight disappears?' },
  ],
  positional: [
    { fen: 'r4rk1/ppp2ppp/8/8/8/8/PPP2PPP/R4RK1 w - - 0 1', a: ['a1d1', 'f1e1'], say: 'Nothing to attack? Improve your worst piece. Rooks want open files, where no pawns block them.' },
    { fen: '6k1/5ppp/8/3N4/8/N7/5PPP/6K1 w - - 0 1', a: ['d5b4', 'd5b6', 'd5c3', 'd5c7', 'd5e3', 'd5e7', 'd5f4', 'd5f6'], sq: ['a3'], say: 'The knight in the center reaches eight squares. The one on the edge reaches four. Center is better.' },
    { fen: 'r4rk1/pppq1ppp/2n5/8/8/2N5/PPP1QPPP/R4RK1 w - - 0 1', any: ['a1d1', 'a1e1', 'f1e1', 'f1d1'], no: 'Nothing is lost, but one of your rooks still does nothing. Give it an open file.', say: 'Your turn. No tactics here. Put a rook on an open file.' },
  ],
};
