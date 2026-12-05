// Shared by the Daily Word, Four Groups, Closest Wins and In Order play views: their stylesheet.
const href = new URL('../../css/plays-a.css', import.meta.url).href;
if (!document.querySelector(`link[href="${href}"]`)) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.append(link);
}
