// Shared by the Emoji Riddle, Word Ladder, Two Truths and Scramble play views: their stylesheet.
const href = new URL('../../css/plays-b.css', import.meta.url).href;
if (![...document.querySelectorAll('link[rel=stylesheet]')].some((l) => l.href === href)) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.append(link);
}
