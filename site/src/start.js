/* The first moments of the page, before the app's code is here. A small classic script in the head:
   - the grey outline on screen is the one of the page that opens (a feed or a list), so nothing jumps later;
   - the theme is the chosen one from the first frame, not dark first and light a moment later;
   - the font comes without holding up the first picture of the page (styles.css has a stand-in of the same width);
   - the first answer of the server is asked for at once, while the code is still on its way (apiCall in app.js
     takes it), and so is the English text for those who read in English. */
(function () {
  // Until the first screen is drawn nothing slides or fades into its look, and the lines for readers without scripts
  // (.plain, server/pages.mjs) stay out of the way (start.css; app.js takes it away).
  document.documentElement.setAttribute('data-booting', '');
  if (self.dotopMoving) return;
  var hash = location.hash.replace(/^#\/?/, '').split(/[/?]/);
  var section = hash[0] || 'feed';
  var page = hash[1] || '';
  document.documentElement.setAttribute('data-start', section === 'feed' || section === 'project' ? 'feed' : 'page');

  var theme = 'auto';
  try { theme = localStorage.getItem('prostim-theme') || 'auto'; } catch (error) {}
  if (theme === 'light' || theme === 'dark' || theme === 'auto') document.documentElement.setAttribute('data-theme', theme);

  var font = document.createElement('link');
  font.rel = 'stylesheet';
  font.crossOrigin = 'anonymous';
  // Safari shows nothing at all until every stylesheet of the page is here, one added by a script too: the white
  // second at the start was this one. A stylesheet for print holds nothing up, and turns into one for the screen.
  font.media = 'print';
  font.onload = function () { font.media = 'all'; };
  font.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap';
  document.head.appendChild(font);

  if (!/^https?:$/.test(location.protocol) || typeof fetch !== 'function') return;
  // The language as src/i18n.js picks it: the choice kept here, else the browser's.
  var lang = '';
  try { lang = localStorage.getItem('dotop-lang') || ''; } catch (error) {}
  if (lang !== 'ru' && lang !== 'en') {
    var list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
    lang = !list[0] || Array.prototype.some.call(list, function (item) { return /^(ru|uk|be|kk)\b/i.test(String(item)); }) ? 'ru' : 'en';
  }
  if (lang === 'en' && self.dotopEnglish) {
    var words = document.createElement('link');
    words.rel = 'modulepreload';
    words.href = self.dotopEnglish;
    document.head.appendChild(words);
  }
  // The same address the app asks for (loadBootstrap): a first page of posts is enough for these three screens.
  var light = (section === 'feed' && !page) || (section === 'ai' && (!page || page === 'connect')) || (section === 'steam' && !page);
  var url = '/api/bootstrap?' + (light ? 'view=feed&' : '') + 'inbox=preview' + (section === 'inbox' && page ? '&chat=' + encodeURIComponent(decodeURIComponent(page)) : '');
  var answer = fetch(url, { credentials: 'same-origin', headers: { 'X-Dotop-Lang': lang } });
  answer.catch(function () {});
  self.dotopFirst = { url: url, lang: lang, at: Date.now(), answer: answer };
})();
