const filled = 'fill="currentColor" stroke="none"';

const paths = {
  home: '<path d="M3.5 10.2 12 3.5l8.5 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-4.2v-6h-5.6v6H5A1.5 1.5 0 0 1 3.5 19z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  inbox: '<path d="M20.5 11.5a8.5 8.5 0 0 1-12.3 7.6L3.5 20.5l1.4-4.4A8.5 8.5 0 1 1 20.5 11.5z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
  up: '<path d="M12 19.5v-15M5.5 11 12 4.5 18.5 11"/>',
  comment: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v10a1.5 1.5 0 0 1-1.5 1.5H9l-5 4z"/>',
  bookmark: '<path d="M6.5 3.5h11a1 1 0 0 1 1 1v16l-6.5-4.2-6.5 4.2v-16a1 1 0 0 1 1-1z"/>',
  share: '<path d="M13.5 4.5 21 11.2l-7.5 6.6v-3.9c-5 0-8.2 1.6-10.5 5.4.8-5.8 3.9-9.8 10.5-10.5z"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  chevronLeft: '<path d="m15 5-7 7 7 7"/>',
  chevronRight: '<path d="m9 5 7 7-7 7"/>',
  chevronUp: '<path d="m5 15 7-7 7 7"/>',
  chevronDown: '<path d="m5 9 7 7 7-7"/>',
  send: '<path d="M20.5 3.5 10 14M20.5 3.5l-6.5 17-4-6.5-6.5-4z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  file: '<path d="M14 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3.5V8h4.5"/>',
  doc: '<path d="M14 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3.5V8h4.5M9 12.5h6M9 16h4"/>',
  folder: '<path d="M3.5 6.5A1.5 1.5 0 0 1 5 5h4.2l2 2.2H19a1.5 1.5 0 0 1 1.5 1.5V18a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18z"/>',
  code: '<path d="m8.5 8-4 4 4 4M15.5 8l4 4-4 4M13.5 5l-3 14"/>',
  sparkle: `<path d="M11 2.5c.6 4.8 2.7 6.9 7.5 7.5-4.8.6-6.9 2.7-7.5 7.5-.6-4.8-2.7-6.9-7.5-7.5 4.8-.6 6.9-2.7 7.5-7.5z" ${filled}/><path d="M18.5 14.5c.2 1.9 1.1 2.8 3 3-1.9.2-2.8 1.1-3 3-.2-1.9-1.1-2.8-3-3 1.9-.2 2.8-1.1 3-3z" ${filled}/>`,
  gamepad: '<path d="M7.5 7h9a5 5 0 0 1 4.9 6l-.6 3.2a2.4 2.4 0 0 1-4.1 1.2L14.5 15h-5l-2.2 2.4a2.4 2.4 0 0 1-4.1-1.2L2.6 13a5 5 0 0 1 4.9-6z"/><path d="M8 10v3M6.5 11.5h3M15.5 11h.01M17.5 12.5h.01"/>',
  rocket: '<path d="M14.5 4.5c2.5-1 5-1 5-1s0 2.5-1 5L12 15l-3-3z"/><path d="M9 12 6 11.5l2.5-3h4M12 15l.5 3 3-2.5v-4M6.5 17.5c-1 1-1.5 3-1.5 3s2-.5 3-1.5"/>',
  coins: '<ellipse cx="12" cy="6.5" rx="6.5" ry="2.8"/><path d="M5.5 6.5v5.5c0 1.5 2.9 2.8 6.5 2.8s6.5-1.3 6.5-2.8V6.5M5.5 12v5.5c0 1.5 2.9 2.8 6.5 2.8s6.5-1.3 6.5-2.8V12"/>',
  pen: '<path d="M4.5 19.5h4l10-10a2.1 2.1 0 0 0-3-3l-10 10z"/><path d="m13.5 8.5 2 2"/>',
  download: '<path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/>',
  external: '<path d="M14 4.5h5.5V10M19.5 4.5 11 13M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  users: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 19.5a6.5 6.5 0 0 1 13 0M16 5.3a3.5 3.5 0 0 1 0 6.4M18 14a6.5 6.5 0 0 1 3.5 5.5"/>',
  box: '<path d="M20 7.5 12 3.5l-8 4v9l8 4 8-4z"/><path d="m4 7.5 8 4 8-4M12 11.5v9"/>',
  film: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="m10 9 5 3-5 3z"/>',
  // The Steam logo (Simple Icons, CC0), for dotop's own ad of publishing in Steam.
  steam: `<path d="M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.862 20.307 6.486 24 11.979 24c6.627 0 11.999-5.373 11.999-12S18.605 0 11.979 0zM7.54 18.21l-1.473-.61c.262.543.714.999 1.314 1.25 1.297.539 2.793-.076 3.332-1.375.263-.63.264-1.319.005-1.949s-.75-1.121-1.377-1.383c-.624-.26-1.29-.249-1.878-.03l1.523.63c.956.4 1.409 1.5 1.009 2.455-.397.957-1.497 1.41-2.454 1.012H7.54zm11.415-9.303c0-1.662-1.353-3.015-3.015-3.015-1.665 0-3.015 1.353-3.015 3.015 0 1.665 1.35 3.015 3.015 3.015 1.663 0 3.015-1.35 3.015-3.015zm-5.273-.005c0-1.252 1.013-2.266 2.265-2.266 1.249 0 2.266 1.014 2.266 2.266 0 1.251-1.017 2.265-2.266 2.265-1.253 0-2.265-1.014-2.265-2.265z" ${filled}/>`,
  // Flat game glyphs for the background of dotop's Steam ad: filled shapes and thick outlines.
  gPad: `<path d="M7.2 6.5h9.6a5.2 5.2 0 0 1 5.1 6.2l-.7 3.6a2.5 2.5 0 0 1-4.3 1.2L14.6 15H9.4l-2.3 2.5a2.5 2.5 0 0 1-4.3-1.2l-.7-3.6a5.2 5.2 0 0 1 5.1-6.2z" ${filled}/>`,
  gStick: `<rect x="3.5" y="16.5" width="17" height="5" rx="1.6" ${filled}/><rect x="11" y="8.5" width="2" height="8.5" ${filled}/><circle cx="12" cy="6.5" r="3.6" ${filled}/>`,
  gDpad: `<path d="M9 2.5h6V9h6.5v6H15v6.5H9V15H2.5V9H9z" ${filled}/>`,
  gBlaster: `<path d="M2.5 7h15.5l1.5-1.5h2v6h-3.5l-1 1.5h-5l-1.5 5.5H6.2l1.3-5.5H4A1.5 1.5 0 0 1 2.5 11.5z" ${filled}/>`,
  gSword: `<path d="M20.5 2.5 21.5 6 10.5 17 7 13.5z" ${filled}/><path d="M4.5 13 11 19.5l-1.6 1.6L2.9 14.6z" ${filled}/><path d="M5.6 17 7 18.4l-3 3L2.6 20z" ${filled}/>`,
  gTrophy: `<path d="M7 3.5h10V9a5 5 0 0 1-10 0zM10.5 14h3v3.5h-3zM7.5 18h9v2.5h-9z" ${filled}/><path d="M7 5H3.5v1.5A3.5 3.5 0 0 0 7 10M17 5h3.5v1.5A3.5 3.5 0 0 1 17 10" fill="none" stroke-width="1.8"/>`,
  gAim: `<circle cx="12" cy="12" r="7" fill="none" stroke-width="2.2"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5" stroke-width="2.2"/><circle cx="12" cy="12" r="1.6" ${filled}/>`,
  gDice: `<path fill-rule="evenodd" d="M7.5 3.5h9a4 4 0 0 1 4 4v9a4 4 0 0 1-4 4h-9a4 4 0 0 1-4-4v-9a4 4 0 0 1 4-4zM8.5 7a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm7 7a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM12 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z" ${filled}/>`,
  gCoin: `<circle cx="12" cy="12" r="8.5" fill="none" stroke-width="2.4"/><circle cx="12" cy="12" r="4.2" ${filled}/>`,
  gHeart: `<path d="M12 20.5s-8-4.8-8-10.4A4.4 4.4 0 0 1 12 7.6a4.4 4.4 0 0 1 8 2.5c0 5.6-8 10.4-8 10.4z" ${filled}/>`,
  gBomb: `<circle cx="10.5" cy="14" r="6.5" ${filled}/><path d="m14.5 9.5 2-2M17.5 4.5l1-1.5M18.5 7.5H20M16.5 4V2.5" fill="none" stroke-width="1.8"/>`,
  gPotion: `<path d="M10 3h4v1.5h-.5v4l4.5 7.5a3 3 0 0 1-2.6 4.5H8.6A3 3 0 0 1 6 16l4.5-7.5v-4H10z" ${filled}/>`,
  gTri: '<path d="M12 4.5 20.5 19h-17z" fill="none" stroke-width="2.4"/>',
  gRing: '<circle cx="12" cy="12" r="7.5" fill="none" stroke-width="2.4"/>',
  gX: '<path d="M5.5 5.5l13 13M18.5 5.5l-13 13" fill="none" stroke-width="2.6"/>',
  gSquare: '<rect x="5" y="5" width="14" height="14" rx="1.5" fill="none" stroke-width="2.4"/>',
  // The feed as vertical reels, and grids of 3×3 and 4×4 for the layout switch
  reel: `<rect x="6.5" y="3" width="11" height="18" rx="2.5"/><path d="M10.6 9.4v5.2l4.1-2.6z" ${filled}/>`,
  grid9: `<g ${filled}><rect x="3.5" y="3.5" width="4.6" height="4.6" rx="1.1"/><rect x="9.7" y="3.5" width="4.6" height="4.6" rx="1.1"/><rect x="15.9" y="3.5" width="4.6" height="4.6" rx="1.1"/><rect x="3.5" y="9.7" width="4.6" height="4.6" rx="1.1"/><rect x="9.7" y="9.7" width="4.6" height="4.6" rx="1.1"/><rect x="15.9" y="9.7" width="4.6" height="4.6" rx="1.1"/><rect x="3.5" y="15.9" width="4.6" height="4.6" rx="1.1"/><rect x="9.7" y="15.9" width="4.6" height="4.6" rx="1.1"/><rect x="15.9" y="15.9" width="4.6" height="4.6" rx="1.1"/></g>`,
  grid16: `<g ${filled}><rect x="3.5" y="3.5" width="3.4" height="3.4" rx="0.8"/><rect x="7.87" y="3.5" width="3.4" height="3.4" rx="0.8"/><rect x="12.24" y="3.5" width="3.4" height="3.4" rx="0.8"/><rect x="16.61" y="3.5" width="3.4" height="3.4" rx="0.8"/><rect x="3.5" y="7.87" width="3.4" height="3.4" rx="0.8"/><rect x="7.87" y="7.87" width="3.4" height="3.4" rx="0.8"/><rect x="12.24" y="7.87" width="3.4" height="3.4" rx="0.8"/><rect x="16.61" y="7.87" width="3.4" height="3.4" rx="0.8"/><rect x="3.5" y="12.24" width="3.4" height="3.4" rx="0.8"/><rect x="7.87" y="12.24" width="3.4" height="3.4" rx="0.8"/><rect x="12.24" y="12.24" width="3.4" height="3.4" rx="0.8"/><rect x="16.61" y="12.24" width="3.4" height="3.4" rx="0.8"/><rect x="3.5" y="16.61" width="3.4" height="3.4" rx="0.8"/><rect x="7.87" y="16.61" width="3.4" height="3.4" rx="0.8"/><rect x="12.24" y="16.61" width="3.4" height="3.4" rx="0.8"/><rect x="16.61" y="16.61" width="3.4" height="3.4" rx="0.8"/></g>`,
  rows: '<path d="M4.5 6.5h15M4.5 12h15M4.5 17.5h15"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
  // Frame shapes for picture blocks: square, tall 4:5, wide 16:9
  ratioSquare: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  ratioTall: '<rect x="6.5" y="3.5" width="11" height="17" rx="2"/>',
  ratioWide: '<rect x="2.5" y="7" width="19" height="10.5" rx="2"/>',
  photos: '<rect x="7.5" y="3.5" width="13" height="13" rx="2.3"/><path d="M16.5 20.5H5.8a2.3 2.3 0 0 1-2.3-2.3V7.5"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m20.5 16-4.5-4.5-8.5 8"/>',
  text: '<path d="M5 6.5h14M5 12h14M5 17.5h9"/>',
  tag: '<path d="M3.5 12.2V5A1.5 1.5 0 0 1 5 3.5h7.2l8.3 8.3-8.7 8.7z"/><circle cx="8.5" cy="8.5" r="1.5"/>',
  branch: '<circle cx="6.5" cy="5.5" r="2"/><circle cx="6.5" cy="18.5" r="2"/><circle cx="17.5" cy="8" r="2"/><path d="M6.5 7.5v9M17.5 10c0 3.5-4 4-11 6.5"/>',
  drive: '<path d="M12 4.5 20.5 19h-17z"/><path d="M8 12.5h8"/>',
  cloud: '<path d="M7 18.5a4.5 4.5 0 1 1 .9-8.9A6 6 0 0 1 19.4 11 3.8 3.8 0 0 1 18 18.5z"/>',
  play: `<path d="M8 5.5v13l10.5-6.5z" ${filled}/>`,
  pin: '<path d="M9 4.5h6l-1 5 3 3v1.5H7v-1.5l3-3z"/><path d="M12 14v6"/>',
  // The lock screen's own slider: a track, its round knob on the left and the way to drag it.
  slideUnlock: `<rect x="2" y="7" width="20" height="10" rx="5"/><circle cx="7" cy="12" r="2.6" ${filled}/><path d="M12 12h5.5M15.5 9.8l2.2 2.2-2.2 2.2"/>`,
  // A phone's number pad: three rows of three keys and the 0 under them.
  keypad: `<g ${filled}><circle cx="6.5" cy="4.5" r="1.6"/><circle cx="12" cy="4.5" r="1.6"/><circle cx="17.5" cy="4.5" r="1.6"/><circle cx="6.5" cy="9.5" r="1.6"/><circle cx="12" cy="9.5" r="1.6"/><circle cx="17.5" cy="9.5" r="1.6"/><circle cx="6.5" cy="14.5" r="1.6"/><circle cx="12" cy="14.5" r="1.6"/><circle cx="17.5" cy="14.5" r="1.6"/><circle cx="12" cy="19.5" r="1.6"/></g>`,
  refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  reply: '<path d="M9 17 4 12l5-5"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
  copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V6a2.5 2.5 0 0 0-2.5-2.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/>',
  flame: '<path d="M12 21c3.9 0 6.5-2.6 6.5-6.3 0-3.7-2.7-5.7-3.8-9.2-2 1.3-2.7 3-2.9 4.6-1-1-1.6-2.3-1.7-3.6C7.6 8.4 5.5 11 5.5 14.7 5.5 18.4 8.1 21 12 21z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  chart: '<path d="M4 20h16"/><path d="M7 16v-4M12 16V6M17 16V9.5"/>',
  eye: '<path d="M2.5 12c1-2.5 4.5-7 9.5-7s8.5 4.5 9.5 7c-1 2.5-4.5 7-9.5 7s-8.5-4.5-9.5-7z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3.5 3.5l17 17M10.4 5.1A9.8 9.8 0 0 1 12 5c5 0 8.5 4.5 9.5 7a13 13 0 0 1-2.6 3.8M6.5 6.6C4.6 8 3.2 10 2.5 12c1 2.5 4.5 7 9.5 7 1.8 0 3.4-.6 4.8-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  shield: '<path d="M12 3.5 19.5 6v6c0 4.4-3.2 7.6-7.5 8.5-4.3-.9-7.5-4.1-7.5-8.5V6z"/><path d="m8.8 12 2.2 2.2 4.3-4.4"/>',
  percent: '<path d="M18.5 5.5 5.5 18.5"/><circle cx="7.5" cy="7.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.3 2.4 3.4 5.2 3.4 8.5s-1.1 6.1-3.4 8.5c-2.3-2.4-3.4-5.2-3.4-8.5S9.7 5.9 12 3.5z"/>',
  minus: '<path d="M5 12h14"/>',
  trash: '<path d="M4.5 7h15M9.5 7V5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 14.5 5v2M6.5 7l.8 11.6A2 2 0 0 0 9.3 20.5h5.4a2 2 0 0 0 2-1.9L17.5 7"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.2-1-1.6-1-2.6 0-.9.7-1.6 1.7-1.6h2.1a3.9 3.9 0 0 0 3.9-3.9C20.5 6.8 16.7 3.5 12 3.5z"/><circle cx="7.8" cy="11" r="1.1"/><circle cx="10.5" cy="7.4" r="1.1"/><circle cx="15" cy="7.6" r="1.1"/>',
  alignLeft: '<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>',
  alignCenter: '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',
  monitor: '<rect x="3.5" y="4.5" width="17" height="11.5" rx="2"/><path d="M9 20h6M12 16v4"/>',
  flag: '<path d="M5.5 20.5v-16M5.5 4.5h11l-2 4 2 4h-11"/>',
  briefcase: '<rect x="3.5" y="7.5" width="17" height="12" rx="2.5"/><path d="M8.5 7.5V6a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v1.5M3.5 12.5h17M12 11.5v2"/>',
  upload: '<path d="M12 15.5V4.5M7.5 9 12 4.5 16.5 9M4.5 15v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3"/>',
  smile: '<circle cx="12" cy="12" r="8.5"/><path d="M8.3 14.2a4.6 4.6 0 0 0 7.4 0M9.2 9.6h.01M14.8 9.6h.01"/>',
  mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/>',
  clip: '<path d="M20 11.4l-7.7 7.7a5 5 0 0 1-7.1-7.1l8.4-8.4a3.3 3.3 0 0 1 4.7 4.7l-8.4 8.4a1.7 1.7 0 0 1-2.4-2.4l7.4-7.4"/>',
  music: '<path d="M9 18.5V5.5l10-2v13"/><circle cx="6.5" cy="18.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>',
  megaphone: '<path d="M4 10v4a1 1 0 0 0 1 1h2l6 4.5v-15L7 9H5a1 1 0 0 0-1 1z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
  crown: '<path d="M4 17.5 3 7.5l5 4 4-6.5 4 6.5 5-4-1 10z"/><path d="M5 20.5h14"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2H4.5z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',
  heart: '<path d="M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10z"/>',
  pip: '<path d="M21 10V6.5A2.5 2.5 0 0 0 18.5 4h-13A2.5 2.5 0 0 0 3 6.5v9A2.5 2.5 0 0 0 5.5 18H9"/><rect x="12" y="13" width="9" height="7" rx="1.8"/>',
  fork: '<path d="M7 3v18"/><path d="M7 8.5c0 3.5 2.5 5.5 6 5.5h6"/><path d="m16 11 3 3-3 3"/>',
  repost: '<path d="M4.5 11V9.5a3 3 0 0 1 3-3h11M15.5 3.5l3 3-3 3M19.5 13v1.5a3 3 0 0 1-3 3h-11M8.5 20.5l-3-3 3-3"/>',
  more: '<circle cx="5.5" cy="12" r="1.4" ' + filled + '/><circle cx="12" cy="12" r="1.4" ' + filled + '/><circle cx="18.5" cy="12" r="1.4" ' + filled + '/>',
  wand: '<path d="m4 20 10.5-10.5M13 5.5l1-2.5 1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1zM18.5 12l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z"/>',
  ban: '<circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/>',
  gear: '<path d="M8.30 5.59 L10.08 4.85 L10.44 2.12 L13.56 2.12 L13.92 4.85 A7.4 7.4 0 0 1 15.70 5.59 L15.70 5.59 L17.88 3.91 L20.09 6.12 L18.41 8.30 A7.4 7.4 0 0 1 19.15 10.08 L19.15 10.08 L21.88 10.44 L21.88 13.56 L19.15 13.92 A7.4 7.4 0 0 1 18.41 15.70 L18.41 15.70 L20.09 17.88 L17.88 20.09 L15.70 18.41 A7.4 7.4 0 0 1 13.92 19.15 L13.92 19.15 L13.56 21.88 L10.44 21.88 L10.08 19.15 A7.4 7.4 0 0 1 8.30 18.41 L8.30 18.41 L6.12 20.09 L3.91 17.88 L5.59 15.70 A7.4 7.4 0 0 1 4.85 13.92 L4.85 13.92 L2.12 13.56 L2.12 10.44 L4.85 10.08 A7.4 7.4 0 0 1 5.59 8.30 L5.59 8.30 L3.91 6.12 L6.12 3.91 L8.30 5.59 A7.4 7.4 0 0 1 10.08 4.85Z"/><circle cx="12" cy="12" r="3"/>',
  phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
  terminal: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="m7 9.5 3 2.5-3 2.5M12.5 15h4.5"/>',
  pause: '<path d="M8.5 5v14M15.5 5v14"/>',
  soundOn: '<path d="M4.5 9.2h3L12 5.5v13l-4.5-3.7h-3a1 1 0 0 1-1-1v-3.6a1 1 0 0 1 1-1z" fill="currentColor"/><path d="M15.6 9.2a4 4 0 0 1 0 5.6M18.4 6.6a7.6 7.6 0 0 1 0 10.8"/>',
  soundOff: '<path d="M4.5 9.2h3L12 5.5v13l-4.5-3.7h-3a1 1 0 0 1-1-1v-3.6a1 1 0 0 1 1-1z" fill="currentColor"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3.3-3.3a4 4 0 0 0-5.7-5.7L12 6.3M14 10a4 4 0 0 0-5.7 0L5 13.3a4 4 0 0 0 5.7 5.7l1.3-1.3"/>',
  skip: '<path d="m6 6 6 6 6-6M6 12.5l6 6 6-6"/>',
  star: '<path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
  bug: '<path d="M8 10a4 4 0 0 1 8 0v4a4 4 0 0 1-8 0z"/><path d="M12 10v8M8 13H4.5M19.5 13H16M9 6.8 7 4.8M15 6.8l2-2M8.3 16.5 5.5 18.5M15.7 16.5l2.8 2"/>',
  bulb: '<path d="M9.5 18h5M10.5 21h3"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  question: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.6.3-1 .8-1 1.5v.5"/><path d="M12 16.9h.01"/>',
  // An open hand with a spark over it: «Помочь».
  helping: `<path d="M2.8 14.2h2.4l2-1.3c.6-.4 1.2-.6 1.9-.6h3.7a1.7 1.7 0 0 1 0 3.4H9.6M14.3 14.9l4.3-2.9a1.7 1.7 0 0 1 2.3.4 1.7 1.7 0 0 1-.4 2.4l-5.6 4.1c-.7.5-1.5.8-2.4.8H2.8"/><path d="M13.4 2.4c.4 2.6 1.5 3.7 4.1 4.1-2.6.4-3.7 1.5-4.1 4.1-.4-2.6-1.5-3.7-4.1-4.1 2.6-.4 3.7-1.5 4.1-4.1z" ${filled}/>`,
  gift: '<rect x="3.5" y="8" width="17" height="4.5" rx="1.2"/><path d="M5 12.5v8h14v-8M12 8v12.5"/><path d="M12 8S10.8 3.5 8.6 3.6C7.4 3.7 6.8 5 7.4 6c.8 1.4 4.6 2 4.6 2zm0 0s1.2-4.5 3.4-4.4c1.2.1 1.8 1.4 1.2 2.4-.8 1.4-4.6 2-4.6 2z"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m10.9 12.1 8.6-8.6M15.5 7.5l2.5 2.5M13.5 9.5l2 2"/>',
  ticket: '<path d="M3.5 7.5a1 1 0 0 1 1-1h15a1 1 0 0 1 1 1V10a2 2 0 0 0 0 4v2.5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V14a2 2 0 0 0 0-4z"/><path d="M14.5 6.5v2M14.5 11v2M14.5 15.5v2"/>'
};

export function icon(name, className = '') {
  return `<svg class="i${className ? ` ${className}` : ''}" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || ''}</svg>`;
}

// The mark: a D whose upper stroke runs out to the left like the arm of a T, with the dot of dotop inside.
const logoBody = 'M19.2 14.75H36.2A17.25 17.25 0 0 1 36.2 49.25H18.2A4.25 4.25 0 0 1 18.2 40.75H36.2A8.75 8.75 0 0 0 36.2 23.25H19.6C17.7 23.25 16.9 22.55 15.6 21.75C13.7 20.5 11.8 19.5 10.3 18.3C9.6 17.75 9.3 17.3 9.3 16.7C9.3 15.9 9.8 15.45 10.6 15.35C13.3 15 16.3 14.75 19.2 14.75Z';
export const logoPath = `${logoBody}M27.2 32A5 5 0 1 1 17.2 32A5 5 0 1 1 27.2 32Z`;
export const logoMark = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="${logoPath}" fill="currentColor"/></svg>`;
// The same mark, white, let into its mint tile: the tile's upper edges throw a soft shade down on the white and a thin
// dark one where they meet it. Nothing is drawn outside the mark.
// The page has to hold `logoReliefFilter` once (index.html does), in an element that is not display:none.
export const logoReliefFilter = '<filter id="logo-relief" x="0" y="0" width="64" height="64" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feOffset in="SourceAlpha" dy="1.7"/><feGaussianBlur stdDeviation="1.35" result="deep1"/><feComposite in="SourceAlpha" in2="deep1" operator="out" result="wall1"/><feFlood flood-color="#0f8571" flood-opacity=".56"/><feComposite in2="wall1" operator="in" result="shade1"/><feOffset in="SourceAlpha" dy=".4"/><feGaussianBlur stdDeviation=".35" result="deep2"/><feComposite in="SourceAlpha" in2="deep2" operator="out" result="wall2"/><feFlood flood-color="#0b6757" flood-opacity=".34"/><feComposite in2="wall2" operator="in" result="shade2"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="shade1"/><feMergeNode in="shade2"/></feMerge></filter>';
export const logoRelief = logoMark.replace('<path ', '<path filter="url(#logo-relief)" ');
// The mark that moves while something loads (start.css says how): a soft mint reflection runs along the D from the
// lower end round to the tip, a gloss crosses the tile, and the dot jumps on top, its shadow on the tile only while it
// is in the air. The letter and what moves are two pictures, so its shades are not drawn again in every frame. `logoWay`
// keeps the reflection inside the letter; it, the dot's shadow and the dot's own shade stand in index.html beside the filter.
export const logoWay = `<clipPath id="logo-way"><path d="${logoBody}"/></clipPath><radialGradient id="logo-shade"><stop offset=".3" stop-color="#06483d" stop-opacity=".5"/><stop offset="1" stop-color="#06483d" stop-opacity="0"/></radialGradient><radialGradient id="logo-dot" cy=".64" r=".64"><stop offset=".55" stop-color="#fff"/><stop offset=".84" stop-color="#d3e9e4"/><stop offset="1" stop-color="#86b9af"/></radialGradient>`;
const way = (name, more = '') => `<path class="${name}"${more} pathLength="100" d="M13.9 45H36.2A13 13 0 0 0 36.2 19H8"/>`;
export const logoMoves = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="${logoBody}" fill="currentColor" filter="url(#logo-relief)"/></svg><svg class="lm" viewBox="0 0 64 64" aria-hidden="true"><circle class="lm-shade" cx="22.2" cy="33.7" r="7.6" fill="url(#logo-shade)"/><g clip-path="url(#logo-way)">${way('lm-draw')}${[49, 45, 41, 37, 33, 29, 25, 22, 19, 16, 13, 10, 7, 4].map(long => way('lm-run', ` style="--long:${long}px"`)).join('')}</g><circle class="lm-dot" cx="22.2" cy="32" r="5" fill="url(#logo-dot)"/></svg>`;
export const logoLive = `<span class="logo-live lm-on">${logoMoves}</span>`;

// Official marks of the services the site works with, in their own colours (not tinted by the theme):
// Google, Yandex ID, Apple and GitHub for signing in; Telegram Stars, CryptoBot, NOWPayments and PayPal for
// paying. Google's «G», the PayPal mark, the CryptoBot icon (app.send.tg) and the NOWPayments icon
// (nowpayments.io) are the files the services publish; Telegram has no file for Stars, so its gold star is
// drawn the way the apps show it.
export const brandMarks = {
  // Amazon Web Services: the white «aws» and the orange smile on squid ink, as in AWS's own marks.
  aws: '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="#232F3E"/><text x="32" y="33" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="23" font-weight="700" fill="#fff" letter-spacing="-.5">aws</text><path d="M13 39.5c10.5 6.8 27.5 6.8 38 0" fill="none" stroke="#F90" stroke-width="3.6" stroke-linecap="round"/><path d="M45.5 36.2l6.6 3.1-3.4 6.3" fill="none" stroke="#F90" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  // Creem: their mark, a cream-coloured «c» on black.
  creem: '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="#0B0B0C"/><path d="M42.5 23.5a13 13 0 1 0 0 17" fill="none" stroke="#FFBE98" stroke-width="7" stroke-linecap="round"/></svg>',
  google: '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
  yandex: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#FC3F1D"/><path fill="#fff" d="M13.3 6.5h-1c-1.9 0-2.8.95-2.8 2.35 0 1.6.68 2.33 2.08 3.28l1.15.78-3.32 4.97H7.5l2.98-4.44C8.76 12.2 7.8 11 7.8 9c0-2.53 1.76-4.26 5.11-4.26h3.31V18.1H13.3V6.5z"/></svg>',
  apple: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.37 12.73c-.02-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.78-3.32-1.8-1.41-.14-2.76.83-3.48.83-.72 0-1.82-.81-3-.79-1.54.02-2.97.9-3.76 2.28-1.61 2.79-.41 6.91 1.15 9.17.77 1.1 1.68 2.34 2.87 2.3 1.15-.05 1.59-.74 2.98-.74 1.39 0 1.78.74 3 .72 1.24-.02 2.03-1.12 2.78-2.23.88-1.28 1.24-2.52 1.26-2.59-.03-.01-2.42-.93-2.44-3.69zM14.1 5.98c.63-.77 1.06-1.83.94-2.89-.91.04-2.02.61-2.67 1.37-.58.67-1.1 1.76-.96 2.8 1.02.08 2.06-.52 2.69-1.28z"/></svg>',
  github: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.18 1.83 1.18 3.09 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"/></svg>',
  stars: '<svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="brand-star-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE15A"/><stop offset="1" stop-color="#FFA215"/></linearGradient></defs><path fill="url(#brand-star-fill)" stroke="url(#brand-star-fill)" stroke-width="1.8" stroke-linejoin="round" d="M12 2.8l2.78 5.64 6.22.9-4.5 4.39 1.06 6.2L12 17l-5.56 2.93 1.06-6.2L3 9.34l6.22-.9z"/><path fill="#FFF3B8" opacity=".55" d="M12 6.2l1.7 3.45 3.8.55-2.75 2.68.65 3.79L12 14.9z"/></svg>',
  cryptobot: '<img src="data:image/png;base64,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" alt="" width="96" height="96">',
  nowpayments: '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="#68AAFF"/><rect x="15" y="15" width="34" height="34" fill="#000"/></svg>',
  paypal: '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#002991" d="M38.914 13.35c0 5.574-5.144 12.15-12.927 12.15H18.49l-.368 2.322L16.373 39H7.056l5.605-36h15.095c5.083 0 9.082 2.833 10.555 6.77a9.687 9.687 0 0 1 .603 3.58z"/><path fill="#60CDFF" d="M44.284 23.7A12.894 12.894 0 0 1 31.53 34.5h-5.206L24.157 48H14.89l1.483-9 1.75-11.178.367-2.322h7.497c7.773 0 12.927-6.576 12.927-12.15 3.825 1.974 6.055 5.963 5.37 10.35z"/><path fill="#008CFF" d="M38.914 13.35C37.31 12.511 35.365 12 33.248 12h-12.64L18.49 25.5h7.497c7.773 0 12.927-6.576 12.927-12.15z"/></svg>'
};

export const brandMark = (id, fallback = '') => (brandMarks[id] ? `<span class="svc-mark ${id}">${brandMarks[id]}</span>` : fallback);

// Marks of the AI engines for the picker: drawn here, simplified, in each service's colours — Claude's starburst,
// OpenAI's knot, DeepSeek's whale, Gemini's star, the Ollama llama and LM Studio's bars — and dotop's own cube for a
// model of one's own (any OpenAI-compatible address).
export const engineMarks = {
  claude: '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="#F4EFE6"/><path d="M37 32.7L54.8 35.2M35.9 35.1L45.4 42.5M33.9 36.6L40.6 53.3M31.3 37L29.6 48.8M28.9 35.9L17.8 50.1M27.4 33.9L16.2 38.4M27 31.3L9.2 28.8M28.1 28.9L18.6 21.5M30.1 27.4L23.4 10.7M32.7 27L34.4 15.2M35.1 28.1L46.2 13.9M36.6 30.1L47.8 25.6" stroke="#D97757" stroke-width="5.5" stroke-linecap="round"/></svg>',
  openai: '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="#0D0D0D"/><g fill="none" stroke="#fff" stroke-width="3.6"><ellipse cx="32" cy="23" rx="6.5" ry="11" transform="rotate(0 32 32)"/><ellipse cx="32" cy="23" rx="6.5" ry="11" transform="rotate(60 32 32)"/><ellipse cx="32" cy="23" rx="6.5" ry="11" transform="rotate(120 32 32)"/><ellipse cx="32" cy="23" rx="6.5" ry="11" transform="rotate(180 32 32)"/><ellipse cx="32" cy="23" rx="6.5" ry="11" transform="rotate(240 32 32)"/><ellipse cx="32" cy="23" rx="6.5" ry="11" transform="rotate(300 32 32)"/></g></svg>',
  deepseek: '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="#4D6BFE"/><path fill="#fff" d="M10 33c0-9 9-15 20-15 7 0 12 2 16 6l6-6c2 4 1 9-2 12l-1 2c0 9-8 16-20 16-11 0-19-6-19-15z"/><circle cx="22" cy="31" r="2.6" fill="#4D6BFE"/><path d="M19 39c5 3 12 3 18 0" fill="none" stroke="#4D6BFE" stroke-width="2.6" stroke-linecap="round"/></svg>',
  gemini: '<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="engine-gemini" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4285F4"/><stop offset=".55" stop-color="#9B72CB"/><stop offset="1" stop-color="#D96570"/></linearGradient></defs><rect width="64" height="64" fill="#131314"/><path fill="url(#engine-gemini)" d="M32 9c1.2 12.4 10.6 21.8 23 23-12.4 1.2-21.8 10.6-23 23-1.2-12.4-10.6-21.8-23-23 12.4-1.2 21.8-10.6 23-23z"/></svg>',
  ollama: '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="#F5F5F4"/><g fill="none" stroke="#111" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 54V33c0-6.5 4.9-11 11-11s11 4.5 11 11v21"/><path d="M24.5 24.5 22 11c3.5.5 6 4 6.5 10.5M39.5 24.5 42 11c-3.5.5-6 4-6.5 10.5"/><ellipse cx="32" cy="41" rx="6" ry="4.5"/></g><circle cx="26.5" cy="33" r="2" fill="#111"/><circle cx="37.5" cy="33" r="2" fill="#111"/></svg>',
  lmstudio: '<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="engine-lmstudio" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4F46E5"/><stop offset="1" stop-color="#9333EA"/></linearGradient></defs><rect width="64" height="64" fill="url(#engine-lmstudio)"/><g fill="#fff"><rect x="14" y="16" width="28" height="5.5" rx="2.75"/><rect x="22" y="25" width="28" height="5.5" rx="2.75" opacity=".85"/><rect x="14" y="34" width="28" height="5.5" rx="2.75" opacity=".7"/><rect x="22" y="43" width="28" height="5.5" rx="2.75" opacity=".55"/></g></svg>',
  own: '<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="engine-own" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#CDD6E4"/><stop offset="1" stop-color="#72DACD"/></linearGradient></defs><rect width="64" height="64" fill="url(#engine-own)"/><g fill="none" stroke="#141A24" stroke-width="3.6" stroke-linejoin="round"><path d="M32 12 50 22v20L32 52 14 42V22z"/><path d="M14 22l18 10 18-10M32 32v20"/></g><circle cx="32" cy="32" r="3.2" fill="#141A24"/></svg>'
};
