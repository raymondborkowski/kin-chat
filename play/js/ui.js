// Shared pieces: icons, app bars, avatars, mini grids, toasts, the countdown and bottom sheets.
import { html, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import { msToMidnight, firstName } from './core.js';
import {
  state, useStore, gamesOn, onLeaderboards, leagueWord, leagueDaily, finishedToday, openTheirGame,
} from './state.js';

// Material Symbols (Apache 2.0), as plain paths.
const PATHS = {
  back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
  help: 'M11 18h2v-2h-2v2zm1-16C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm0-14c-2.21 0-4 1.79-4 4h2c0-1.1.9-2 2-2s2 .9 2 2c0 2-3 1.75-3 5h2c0-2.25 3-2.5 3-5 0-2.21-1.79-4-4-4z',
  home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
  trophy: 'M19 5h-2V3H7v2H5c-1.1 0-2 .9-2 2v1c0 2.55 1.92 4.63 4.39 4.94.63 1.5 1.98 2.63 3.61 2.96V19H7v2h10v-2h-4v-3.1c1.63-.33 2.98-1.46 3.61-2.96C19.08 12.63 21 10.55 21 8V7c0-1.1-.9-2-2-2zM5 8V7h2v3.82C5.84 10.4 5 9.3 5 8zm14 0c0 1.3-.84 2.4-2 2.82V7h2v1z',
  person: 'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
  shuffle: 'M10.59 9.17 5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z',
  backspace: 'M22 3H7c-.69 0-1.23.35-1.59.88L0 12l5.41 8.11c.36.53.9.89 1.59.89h15c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-3 12.59L17.59 17 14 13.41 10.41 17 9 15.59 12.59 12 9 8.41 10.41 7 14 10.59 17.59 7 19 8.41 15.41 12 19 15.59z',
  lock: 'M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z',
  share: 'M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92 1.61 0 2.92-1.31 2.92-2.92s-1.31-2.92-2.92-2.92z',
  check: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z',
  grid: 'M3 3v8h8V3H3zm6 6H5V5h4v4zm-6 4v8h8v-8H3zm6 6H5v-4h4v4zm4-16v8h8V3h-8zm6 6h-4V5h4v4zm-6 4v8h8v-8h-8zm6 6h-4v-4h4v4z',
  target: 'M19.07 4.93l-1.41 1.41C19.1 7.79 20 9.79 20 12c0 4.42-3.58 8-8 8s-8-3.58-8-8c0-4.08 3.05-7.44 7-7.93v2.02C8.16 6.57 6 9.03 6 12c0 3.31 2.69 6 6 6s6-2.69 6-6c0-1.66-.67-3.16-1.76-4.24l-1.41 1.41C15.55 9.9 16 10.9 16 12c0 2.21-1.79 4-4 4s-4-1.79-4-4c0-1.86 1.28-3.41 3-3.86v2.14c-.6.35-1 .98-1 1.72 0 1.1.9 2 2 2s2-.9 2-2c0-.74-.4-1.38-1-1.72V2h-1C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10c0-2.76-1.12-5.26-2.93-7.07z',
  word: 'M2 7.5A1.5 1.5 0 0 1 3.5 6h3A1.5 1.5 0 0 1 8 7.5v9A1.5 1.5 0 0 1 6.5 18h-3A1.5 1.5 0 0 1 2 16.5zM9 7.5A1.5 1.5 0 0 1 10.5 6h3A1.5 1.5 0 0 1 15 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-3A1.5 1.5 0 0 1 9 16.5zM16 7.5A1.5 1.5 0 0 1 17.5 6h3A1.5 1.5 0 0 1 22 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-3a1.5 1.5 0 0 1-1.5-1.5z',
  clock: 'M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z',
  logout: 'M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z',
  install: 'M18 1.01 8 1c-1.1 0-2 .9-2 2v3h2V5h10v14H8v-1H6v3c0 1.1.9 2 2 2h10c1.1 0 2-.9 2-2V3c0-1.1-.9-1.99-2-1.99zM10 15h2V8H5v2h3.59L3 15.59 4.41 17 10 11.41V15z',
  bulb: 'M9 21c0 .55.45 1 1 1h4c.55 0 1-.45 1-1v-1H9v1zm3-19C8.14 2 5 5.14 5 9c0 2.38 1.19 4.47 3 5.74V17c0 .55.45 1 1 1h6c.55 0 1-.45 1-1v-2.26c1.81-1.27 3-3.36 3-5.74 0-3.86-3.14-7-7-7z',
  star: 'M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
  group: 'M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z',
  expand: 'M16.59 8.59 12 13.17 7.41 8.59 6 10l6 6 6-6z',
  add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  settings: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
  bell: 'M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z',
  close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  flame: 'M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67zM11.71 19c-1.78 0-3.22-1.4-3.22-3.14 0-1.62 1.05-2.76 2.81-3.12 1.77-.36 3.6-1.21 4.62-2.58.39 1.29.59 2.65.59 4.04 0 2.65-2.15 4.8-4.8 4.8z',
  // SF Symbols stand-ins: the tab bar, toolbar and each game's mark, as in the iPhone app.
  apps: 'M4.2 2.6h2.2a1.6 1.6 0 0 1 1.6 1.6v2.2a1.6 1.6 0 0 1 -1.6 1.6h-2.2a1.6 1.6 0 0 1 -1.6 -1.6v-2.2a1.6 1.6 0 0 1 1.6 -1.6zM10.9 2.6h2.2a1.6 1.6 0 0 1 1.6 1.6v2.2a1.6 1.6 0 0 1 -1.6 1.6h-2.2a1.6 1.6 0 0 1 -1.6 -1.6v-2.2a1.6 1.6 0 0 1 1.6 -1.6zM17.6 2.6h2.2a1.6 1.6 0 0 1 1.6 1.6v2.2a1.6 1.6 0 0 1 -1.6 1.6h-2.2a1.6 1.6 0 0 1 -1.6 -1.6v-2.2a1.6 1.6 0 0 1 1.6 -1.6zM4.2 9.3h2.2a1.6 1.6 0 0 1 1.6 1.6v2.2a1.6 1.6 0 0 1 -1.6 1.6h-2.2a1.6 1.6 0 0 1 -1.6 -1.6v-2.2a1.6 1.6 0 0 1 1.6 -1.6zM10.9 9.3h2.2a1.6 1.6 0 0 1 1.6 1.6v2.2a1.6 1.6 0 0 1 -1.6 1.6h-2.2a1.6 1.6 0 0 1 -1.6 -1.6v-2.2a1.6 1.6 0 0 1 1.6 -1.6zM17.6 9.3h2.2a1.6 1.6 0 0 1 1.6 1.6v2.2a1.6 1.6 0 0 1 -1.6 1.6h-2.2a1.6 1.6 0 0 1 -1.6 -1.6v-2.2a1.6 1.6 0 0 1 1.6 -1.6zM4.2 16h2.2a1.6 1.6 0 0 1 1.6 1.6v2.2a1.6 1.6 0 0 1 -1.6 1.6h-2.2a1.6 1.6 0 0 1 -1.6 -1.6v-2.2a1.6 1.6 0 0 1 1.6 -1.6zM10.9 16h2.2a1.6 1.6 0 0 1 1.6 1.6v2.2a1.6 1.6 0 0 1 -1.6 1.6h-2.2a1.6 1.6 0 0 1 -1.6 -1.6v-2.2a1.6 1.6 0 0 1 1.6 -1.6zM17.6 16h2.2a1.6 1.6 0 0 1 1.6 1.6v2.2a1.6 1.6 0 0 1 -1.6 1.6h-2.2a1.6 1.6 0 0 1 -1.6 -1.6v-2.2a1.6 1.6 0 0 1 1.6 -1.6z',
  personCircle: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 4c1.93 0 3.5 1.57 3.5 3.5S13.93 13 12 13s-3.5-1.57-3.5-3.5S10.07 6 12 6zm0 14c-2.03 0-4.43-.82-6.14-2.88C7.55 15.8 9.68 15 12 15s4.45.8 6.14 2.12C16.43 19.18 14.03 20 12 20z',
  trophyFill: 'M18 3V2H6v1H2v3c0 2.4 1.7 4.4 4 4.9.7 2.1 2.5 3.7 4.8 4V18H8v1.8C8 20.5 8.4 21 9 21h6c.6 0 1-.5 1-1.2V18h-2.8v-3.1c2.3-.3 4.1-1.9 4.8-4C20.3 10.4 22 8.4 22 6V3h-4zM4 6V5h2v3.8C4.8 8.4 4 7.3 4 6zm16 0c0 1.3-.8 2.4-2 2.8V5h2v1z',
  personAdd: 'M10 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0-6.2c1.21 0 2.2.99 2.2 2.2s-.99 2.2-2.2 2.2-2.2-.99-2.2-2.2.99-2.2 2.2-2.2zM3.8 18.2c.2-.9 3.1-2.4 6.2-2.4.6 0 1.2.1 1.8.2.2-.6.5-1.2.9-1.7-.9-.2-1.8-.3-2.7-.3-2.7 0-8 1.3-8 4V20h10.3c-.3-.5-.5-1.1-.6-1.8H3.8zM18 13a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm2.5 5.8h-1.7v1.7h-1.6v-1.7h-1.7v-1.6h1.7v-1.7h1.6v1.7h1.7v1.6z',
  shareUp: 'M12 2.6 7.6 7l1.2 1.2 2.4-2.4V15h1.6V5.8l2.4 2.4L16.4 7zM6.5 9.5C5.7 9.5 5 10.2 5 11v9c0 .8.7 1.5 1.5 1.5h11c.8 0 1.5-.7 1.5-1.5v-9c0-.8-.7-1.5-1.5-1.5H15v1.6h2.4v8.8H6.6v-8.8H9V9.5z',
  xmark: 'M18.3 5.71a1 1 0 0 0-1.41 0L12 10.59 7.11 5.7A1 1 0 0 0 5.7 7.11L10.59 12 5.7 16.89a1 1 0 1 0 1.41 1.41L12 13.41l4.89 4.89a1 1 0 0 0 1.41-1.41L13.41 12l4.89-4.89a1 1 0 0 0 0-1.4z',
  chevronLeft: 'M15.7 4.3a1 1 0 0 1 0 1.4L9.41 12l6.3 6.3a1 1 0 0 1-1.42 1.4l-7-7a1 1 0 0 1 0-1.4l7-7a1 1 0 0 1 1.42 0z',
  chevronRight: 'M8.3 4.3a1 1 0 0 1 1.4 0l7 7a1 1 0 0 1 0 1.4l-7 7a1 1 0 0 1-1.4-1.4l6.29-6.3L8.3 5.7a1 1 0 0 1 0-1.4z',
  chevronDown: 'M4.3 8.3a1 1 0 0 1 1.4 0L12 14.59l6.3-6.3a1 1 0 1 1 1.4 1.42l-7 7a1 1 0 0 1-1.4 0l-7-7a1 1 0 0 1 0-1.42z',
  ellipsis: 'M6 10.2a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6zm6 0a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6zm6 0a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6z',
  checkmark: 'M9.55 18.2a1.2 1.2 0 0 1-.87-.37l-5-5.2a1.2 1.2 0 1 1 1.73-1.66l4.12 4.28 9.03-10.1a1.2 1.2 0 1 1 1.79 1.6l-9.9 11.05a1.2 1.2 0 0 1-.88.4z',
  play: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm-2-3.5 6-4.5-6-4.5z',
  playFill: 'M8 5.14v13.72a1 1 0 0 0 1.52.85l10.4-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z',
  eyeSlash: 'M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46A11.8 11.8 0 0 0 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2zm4.31-.78 3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01z',
  handRaised: 'M21 7.5c0-1-.8-1.8-1.8-1.8-.3 0-.5.1-.7.2V4.7c0-1-.8-1.8-1.8-1.8-.3 0-.6.1-.8.2C15.7 2.4 15 2 14.3 2c-.8 0-1.4.4-1.7 1.1-.3-.2-.6-.3-1-.3-1 0-1.8.8-1.8 1.8v7.1l-1.5-1.6c-.7-.7-1.8-.7-2.5 0-.7.6-.7 1.7-.1 2.4l4.4 5.6c1.2 1.6 3.1 2.6 5.1 2.6h.6c3 0 5.4-2.4 5.4-5.4V7.5z',
  bellFill: 'M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z',
  key: 'M12.65 10A5.99 5.99 0 0 0 7 6c-3.31 0-6 2.69-6 6s2.69 6 6 6a5.99 5.99 0 0 0 5.65-4H17v4h4v-4h2v-4H12.65zM7 14c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z',
  noEmoji: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zM4 12c0-1.85.63-3.55 1.69-4.9L16.9 18.31A7.9 7.9 0 0 1 12 20c-4.42 0-8-3.58-8-8zm14.31 4.9L7.1 5.69A7.9 7.9 0 0 1 12 4c4.42 0 8 3.58 8 8 0 1.85-.63 3.55-1.69 4.9z',
  squares: 'M4.5 3h5A1.5 1.5 0 0 1 11 4.5v5A1.5 1.5 0 0 1 9.5 11h-5A1.5 1.5 0 0 1 3 9.5v-5A1.5 1.5 0 0 1 4.5 3zm10 0h5A1.5 1.5 0 0 1 21 4.5v5a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 13 9.5v-5A1.5 1.5 0 0 1 14.5 3zm-10 10h5a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 9.5 21h-5A1.5 1.5 0 0 1 3 19.5v-5A1.5 1.5 0 0 1 4.5 13zm10 0h5a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5h-5a1.5 1.5 0 0 1-1.5-1.5v-5a1.5 1.5 0 0 1 1.5-1.5z',
  scope: 'M20.94 11A8.99 8.99 0 0 0 13 3.06V1h-2v2.06A8.99 8.99 0 0 0 3.06 11H1v2h2.06A8.99 8.99 0 0 0 11 20.94V23h2v-2.06A8.99 8.99 0 0 0 20.94 13H23v-2h-2.06zM12 19c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z',
  textbox: 'M5 4h14a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zm0 2a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1zm6.1 2h1.8l3.2 8h-1.9l-.7-1.9h-3l-.7 1.9H7.9zm.9 2.4-1 2.7h2z',
  listNumber: 'M2 17h2v.5H3v1h1v.5H2v1h3v-4H2v1zm1-9h1V4H2v1h1v3zm-1 3h1.8L2 13.1v.9h3v-1H3.2L5 10.9V10H2v1zm5-6v2h14V5H7zm0 14h14v-2H7v2zm0-6h14v-2H7v2z',
  smile: 'M12 2C6.47 2 2 6.48 2 12s4.47 10 10 10 10-4.48 10-10S17.52 2 12 2zM8.5 8a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zm7 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM12 17.5c-2.33 0-4.31-1.46-5.11-3.5h10.22c-.8 2.04-2.78 3.5-5.11 3.5z',
  stairs: 'M3 21v-2h4v-4h4v-4h4V7h4V3h2v6h-4v4h-4v4H9v4z',
  seal: 'M23 12l-2.44-2.79.34-3.69-3.61-.82-1.89-3.2L12 2.96 8.6 1.5 6.71 4.69 3.1 5.5l.34 3.7L1 12l2.44 2.79-.34 3.7 3.61.82L8.6 22.5l3.4-1.47 3.4 1.46 1.89-3.19 3.61-.82-.34-3.69L23 12zm-12.91 4.72-3.8-3.81 1.48-1.48 2.32 2.33 5.85-5.87 1.48 1.48-7.33 7.35z',
  diamond: 'M12 2.5a1 1 0 0 1 .78.37l8 10a1 1 0 0 1 0 1.25l-8 7a1 1 0 0 1-1.56 0l-8-7a1 1 0 0 1 0-1.25l8-10A1 1 0 0 1 12 2.5z',
  globe: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z',
  zoomIn: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14zm2.5-4h-2v2H9v-2H7V9h2V7h1v2h2v1z',
  twelve: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zM9.4 16.5H7.8V9.3l-1.5.6V8.4l2.9-1h.2zm7.2 0h-5.4v-1.2l2.6-2.8c.4-.4.6-.7.8-1 .2-.3.2-.5.2-.8 0-.3-.1-.6-.3-.8-.2-.2-.5-.3-.8-.3-.4 0-.7.1-.9.4-.2.2-.3.6-.3 1h-1.6c0-.5.1-.9.3-1.3.2-.4.5-.7.9-.9.4-.2.9-.3 1.4-.3.8 0 1.4.2 1.8.6.4.4.6.9.6 1.5 0 .4-.1.8-.3 1.2-.2.4-.6.9-1.1 1.4l-1.6 1.7h3.6z',
};

export const Icon = ({ name, size = 24, label }) => html`
  <svg class="icon" width=${size} height=${size} viewBox="0 0 24 24" aria-hidden=${label ? null : 'true'}
       role=${label ? 'img' : null} aria-label=${label || null} focusable="false"><path d=${PATHS[name]} /></svg>`;

export const GoogleLogo = () => html`
  <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
  </svg>`;

/** Top app bar for a game: back, title and number, help. The group's people for the open game sit right under it. */
export const GameBar = ({ title, subtitle, onBack, onHelp }) => html`
  <header class="game-bar">
    <button class="glass-circle" onClick=${onBack} aria-label="Back to Today"><${Icon} name="xmark" size=${20} /></button>
    <div class="game-bar-title">
      <h1>${title}</h1>
      <p>${subtitle}</p>
    </div>
    ${onHelp
      ? html`<button class="glass-circle" onClick=${onHelp} aria-label="How to play"><span class="glyph-text" aria-hidden="true">?</span></button>`
      : html`<span class="icon-btn-spacer"></span>`}
  </header>
  ${state.game && html`<${MembersStrip} game=${state.game} key=${state.game} />`}`;

/**
 * Who in the group has finished this game today, as a row of faces under the game's bar.
 * The same people the boards show (not me, not kids without the app, not people remembered, not anyone off the leaderboards).
 * Finished first, then by name. Tapping someone opens their game once I've finished mine.
 */
function MembersStrip({ game }) {
  const s = useStore();
  const [note, setNote] = useState(null);
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);
  // A game the group doesn't play (one I play on my own) has nobody to show.
  if (!s.me || !gamesOn().includes(game)) return null;
  const rows = (game === 'word' ? leagueWord() : leagueDaily().filter((r) => r.game === game)).filter((r) => r.day === s.today);
  const done = new Set(rows.map((r) => r.person_id));
  const people = s.people
    .filter((p) => p.id !== s.me.id && p.uses_app !== false && !p.in_memory && onLeaderboards(p.id))
    .map((p) => ({ ...p, first: firstName(p.name), finished: done.has(p.id) }))
    .sort((a, b) => b.finished - a.finished || a.first.localeCompare(b.first));
  if (!people.length) return null;
  const say = (text) => {
    clearTimeout(timer.current);
    setNote({ text, key: Date.now() });
    timer.current = setTimeout(() => setNote(null), 2400);
  };
  const tap = (p) => {
    if (!p.finished) return say(`${p.first} hasn't played this one yet.`);
    if (!finishedToday(game)) return say(`Finish yours to see ${p.first}'s game.`);
    openTheirGame(p.id, game, s.today);
  };
  return html`<div class="members-strip-wrap">
    <ul class="members-strip" aria-label="Your group today">
      ${people.map((p) => html`<li key=${p.id}>
        <button class=${`member ${p.finished ? 'finished' : ''}`} onClick=${() => tap(p)}
            aria-label=${`${p.first}, ${p.finished ? 'finished' : "hasn't played yet"}`}>
          <span class="member-face"><${Avatar} person=${p} size=${38} />
            ${p.finished && html`<span class="member-check" aria-hidden="true"><${Icon} name="checkmark" size=${14} /></span>`}</span>
          <span class="member-name">${p.first}</span>
        </button>
      </li>`)}
    </ul>
    <div class="members-note" role="status" aria-live="polite">${note && html`<span key=${note.key}>${note.text}</span>`}</div>
  </div>`;
}

/** The app's palette for people and groups (Theme.color). */
export const PALETTE = ['#D96147', '#338C99', '#DE9E33', '#736BBF', '#599E61', '#CC6694'];
const hash = (text = '') => [...text].reduce((t, c) => t + c.codePointAt(0), 0);
export const tintFor = (id) => PALETTE[hash(String(id || '')) % PALETTE.length];
const initials = (name = '?') => name.trim().split(/\s+/).slice(0, 2).map((w) => [...w][0] || '').join('').toUpperCase() || '?';

/** Someone's initials on a soft tint, as the iPhone draws people without a photo. */
export const Avatar = ({ person, size = 40 }) => {
  const text = initials(person?.name);
  return html`<span class=${`avatar ${text.length > 1 ? 'two' : ''}`} style=${`--size:${size}px;--tint:${tintFor(person?.household_id || person?.id)}`}
    aria-hidden="true">${text}</span>`;
};

const WORD_SQUARE = { '🟩': 'hit', '🟨': 'near', '⬜': 'miss' };
const GROUP_SQUARE = { '🟨': 't1', '🟩': 't2', '🟧': 't3', '🟪': 't4' };

/** The colored squares of a result, drawn as tiles rather than emoji. */
export const MiniGrid = ({ grid, kind = 'word', size = 8 }) => html`
  <span class="mini-grid" style=${`--sq:${size}px`} aria-hidden="true">
    ${grid.split('\n').filter(Boolean).map((row) => html`
      <span class="mini-row">
        ${[...row].filter((c) => c !== '️').map((c) => html`<span class=${`sq ${(kind === 'word' ? WORD_SQUARE : GROUP_SQUARE)[c] || ''}`}></span>`)}
      </span>`)}
  </span>`;

/** A toast that announces itself to screen readers. */
export function useToast() {
  const [toast, setToast] = useState(null);
  const timer = useRef();
  const show = (text, ms = 1600) => {
    clearTimeout(timer.current);
    setToast({ text, key: Date.now() });
    timer.current = setTimeout(() => setToast(null), ms);
  };
  const view = html`<div class="toast-slot" role="status" aria-live="assertive">
    ${toast && html`<div class="toast" key=${toast.key}>${toast.text}</div>`}
  </div>`;
  return [view, show];
}

/** Ticks once a second; re-renders whatever uses it. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

export function Countdown({ label = 'New puzzles in', seconds = true }) {
  const now = useNow(seconds ? 1000 : 30000);
  const left = Math.floor(msToMidnight(now) / 1000);
  const h = Math.floor(left / 3600), m = Math.floor((left % 3600) / 60), s = left % 60;
  return html`<p class="countdown"><${Icon} name="clock" size=${18} />
    <span>${label} <strong>${h}h ${m}m${seconds ? ` ${s}s` : ''}</strong></span></p>`;
}

/** A Material bottom sheet on a real <dialog>, so focus and Escape behave. `done: null` drops the closing button. */
export function Sheet({ open, onClose, title, children, done = 'Got it' }) {
  const ref = useRef();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return html`<dialog ref=${ref} class="sheet" aria-label=${title} onClose=${onClose}
      onClick=${(e) => { if (e.target === ref.current) ref.current.close(); }}>
    <div class="sheet-body">
      <div class="sheet-handle" aria-hidden="true"></div>
      ${children}
      ${done && html`<button class="btn filled wide" onClick=${() => ref.current.close()}>${done}</button>`}
    </div>
  </dialog>`;
}

export async function shareText(text, toast) {
  try {
    if (navigator.share) { await navigator.share({ text }); return; }
    await navigator.clipboard.writeText(text);
    toast?.('Copied to clipboard');
  } catch (e) {
    if (e?.name !== 'AbortError') toast?.("Couldn't share");
  }
}

/** A hardware keyboard, for the latest handler (kept in a ref, so fast typing never hits a stale one).
    Keys typed inside a sheet or a text field are left alone. */
export function useKeys(handler) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('dialog[open], input, textarea')) return;
      ref.current(e);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const vibrate = (pattern = 8) => { try { navigator.vibrate?.(pattern); } catch { /* not on this device */ } };
