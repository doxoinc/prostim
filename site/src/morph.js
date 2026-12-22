/* New HTML over what is already on the screen. A page of dotop is drawn from its data as one piece of HTML; when
   fresh data comes (a message, a balance, the channel that came back) the same page is drawn again, and putting that
   HTML in whole would blink: every picture is decoded anew, animations start over, an opened block closes, a video
   stops. morph() compares the new HTML with what is there and changes only what differs: a text, an attribute, a row
   that came or went. The result is the page the new HTML describes; what is the same is not touched.

   A few things belong to the screen and not to the data, and stay: a picture that has already come («loaded»), the
   entrance of a page that is still playing, and, when `typing` is set, an opened <details> and what is being typed. */

const STAYS = ['loaded', 'ready', 'image-unavailable', 'route-in', 'route-fade'];
const PICTURE_STAYS = STAYS.slice(0, 3); // said of the picture inside: only while it is the same one
// Set on a picture by src/isolate.js: it was asked for again the way an isolated page needs.
const PICTURE_MARKS = ['crossorigin', 'data-cors'];
const WHOLE = new Set(['svg', 'video', 'audio', 'iframe', 'canvas', 'object']);

export function canMorph(root) {
  return Boolean(root?.firstChild) && typeof root.isEqualNode === 'function' && typeof document.createElement === 'function';
}

// prepare: what is done to the new HTML before it is compared (its translation: the screen is already translated).
export function morph(root, html, { typing = false, prepare = null } = {}) {
  const template = document.createElement('template');
  template.innerHTML = html;
  prepare?.(template.content);
  morphChildren(root, template.content, typing);
}

// What a node is among its neighbours: a row with an id is the same row wherever it stands, the rest go by their
// tag and the first word of their class.
function nameOf(node) {
  if (node.nodeType !== 1) return `#${node.nodeType}`;
  const data = node.dataset || {};
  const id = node.id || data.key || (data.id ? `${data.action || ''}:${data.id}` : '') || node.getAttribute('href') || data.handle || '';
  return `${node.localName}.${(node.getAttribute('class') || '').trim().split(/\s+/)[0]}#${id}`;
}

function morphChildren(have, want, typing) {
  const next = [...want.childNodes];
  const left = new Map(); // how many of each name are still to come
  for (const node of next) { const name = nameOf(node); left.set(name, (left.get(name) || 0) + 1); }
  let at = have.firstChild;
  for (const fresh of next) {
    const name = nameOf(fresh);
    left.set(name, left.get(name) - 1);
    // What stands here and is not in the new page any more goes; what comes later waits for its turn.
    while (at && nameOf(at) !== name && !left.get(nameOf(at))) { const gone = at; at = at.nextSibling; gone.remove(); }
    let same = at;
    while (same && nameOf(same) !== name) same = same.nextSibling;
    if (!same) { have.insertBefore(fresh, at); continue; }
    if (same === at) at = at.nextSibling; else have.insertBefore(same, at);
    morphNode(same, fresh, typing);
  }
  while (at) { const gone = at; at = at.nextSibling; gone.remove(); }
}

// A drawing gets fresh names for its gradients each time it is written: they say nothing about how it looks.
function drawingOf(svg) {
  let html = svg.outerHTML;
  [...svg.querySelectorAll('[id]')].forEach((part, index) => { html = html.replaceAll(part.id, `~${index}~`); });
  return html;
}

function morphNode(have, want, typing) {
  if (have.nodeType !== 1) { if (have.data !== want.data) have.data = want.data; return; }
  if (have.isEqualNode(want)) { if (!typing) resetFields(have); return; }
  if (WHOLE.has(have.localName)) {
    if (have.localName === 'svg' && drawingOf(have) === drawingOf(want)) return;
    // The same video or frame goes on; a drawing or another address takes the old one's place.
    if (have.localName !== 'svg' && have.getAttribute('src') === want.getAttribute('src') && have.getAttribute('src')) return;
    have.replaceWith(want);
    return;
  }
  morphAttributes(have, want, typing);
  if (have.localName === 'textarea') { if (have.defaultValue !== want.defaultValue) have.defaultValue = want.defaultValue; }
  else morphChildren(have, want, typing);
  if (!typing) resetFields(have);
}

function morphAttributes(have, want, typing) {
  const picture = have.localName === 'img' && have.getAttribute('src') === want.getAttribute('src');
  const stays = have.classList.length ? STAYS.filter(name => have.classList.contains(name) && !want.classList.contains(name)) : [];
  // Another picture inside has not come yet, whatever the one before it did.
  const kept = samePicture(have, want) ? stays : stays.filter(name => !PICTURE_STAYS.includes(name));
  for (const name of kept) want.classList.add(name);
  for (const { name } of [...have.attributes]) {
    if (want.hasAttribute(name)) continue;
    if (picture && PICTURE_MARKS.includes(name)) continue;
    if (typing && name === 'open' && have.localName === 'details') continue;
    if (name === 'style' && kept.length) continue;
    have.removeAttribute(name);
  }
  for (const { name, value } of [...want.attributes]) if (have.getAttribute(name) !== value) have.setAttribute(name, value);
}

const pictureOf = element => (element.localName === 'img' ? element : element.querySelector('img'))?.getAttribute('src') || '';
const samePicture = (have, want) => pictureOf(have) === pictureOf(want);

// A field goes back to what the page says, as in a page drawn anew: a form that was sent is empty again.
function resetFields(element) {
  const fields = element.matches('input, textarea, select') ? [element] : element.querySelectorAll('input, textarea, select');
  for (const field of fields) {
    if (field.type === 'checkbox' || field.type === 'radio') { if (field.checked !== field.defaultChecked) field.checked = field.defaultChecked; }
    else if (field.type === 'file') { if (field.value) field.value = ''; }
    else if (field.localName === 'select') {
      const chosen = [...field.options].findIndex(option => option.defaultSelected);
      const index = chosen < 0 && !field.multiple ? 0 : chosen;
      if (field.selectedIndex !== index && field.options.length) field.selectedIndex = index;
    } else if (field.value !== field.defaultValue) field.value = field.defaultValue;
  }
}
