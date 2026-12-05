// The optional daily games, off by default (a group's organizer turns them on in group settings).
// Same games, rules and points as the iPhone app; each day's puzzle comes from daily_puzzles,
// exported from the app's own schedule (Kin/ScheduleExport*.swift), so both platforms play the same one.
//
// Each module's default export describes one game:
//   id      'order' | 'emoji' | 'ladder' | 'truths' | 'scramble' | 'rare' | 'twelve' | 'hotcold' | 'zoom'
//   title   as on the iPhone ("In Order", ...), pitch: one short line, emoji: the tile icon
//   short   a one-word label for the group board ("Order")
//   Game    the full-screen Preact component; reads state.puzzles[id], saves with recordDaily(id, score, detail)
//   tile(puzzle)        { status: 'fresh' } or { status: 'midway', line } from in-progress local state
//   done(row, puzzle)   one line for my finished result ("3 of 3 right"), without the points
//   cell(row, puzzle)   optional small html for the group board once I've played (else a check mark)
import order from './order.js';
import emoji from './emoji.js';
import truths from './truths.js';
import ladder from './ladder.js';
import scramble from './scramble.js';
import twelve from './twelve.js';
import rare from './rare.js';
import hotcold from './hotcold.js';
import zoom from './zoom.js';

export const EXTRA_GAMES = [order, emoji, ladder, truths, scramble, rare, twelve, hotcold, zoom].filter(Boolean);
