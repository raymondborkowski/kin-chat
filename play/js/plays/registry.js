// How someone played each game, for the "their game" sheet (Today's board, a person's page, the League).
// One module per game, `js/plays/<id>.js`, whose default export is a Preact component:
//   ({ row, play, puzzle, mine }) => html
//   row     their result row: word {guesses, solved, grid}, the others {score, detail}
//   play    what the game saved in `play` (parsed JSON; null for results from before plays were saved,
//           so always fall back to the row's grid or detail)
//   puzzle  that day's puzzle (daily_puzzles payload) so answers can be shown in full
//   mine    true when it's my own game
// The sheet only opens on a game I've finished (or a past day), so a play may show every answer.
import word from './word.js';
import groups from './groups.js';
import closest from './closest.js';
import order from './order.js';
import emoji from './emoji.js';
import ladder from './ladder.js';
import truths from './truths.js';
import scramble from './scramble.js';
import rare from './rare.js';
import twelve from './twelve.js';
import hotcold from './hotcold.js';
import zoom from './zoom.js';

export const PLAYS = { word, groups, closest, order, emoji, ladder, truths, scramble, rare, twelve, hotcold, zoom };
