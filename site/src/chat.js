// Chat extras shared by the server (what it accepts) and the browser (what it shows):
// quick reactions on messages, an emoji panel and a sticker pack drawn with CSS, no image files.

export const chatReactions = ['❤️', '👍', '😂', '😮', '😢', '🔥', '👏', '🎮'];

export const chatEmoji = [
  '😀', '😁', '😂', '🥹', '😊', '😍', '🤩', '😎', '🤔', '😮', '😴', '🥲', '😅', '😢', '😡', '🤯',
  '👍', '👎', '👏', '🙌', '🙏', '💪', '🤝', '👀', '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '✨',
  '🔥', '🎉', '🚀', '💡', '🎮', '🕹️', '🏆', '💰', '📈', '🐛', '🛠️', '💻', '📱', '🎨', '🎵', '☕'
];

// Each sticker: an emoji, a short caption and two colours for its badge.
export const chatStickers = [
  { id: 'gg', emoji: '🎮', label: 'GG', colors: ['#72c8de', '#84dcc4'] },
  { id: 'release', emoji: '🚀', label: 'Релиз!', colors: ['#3a90b8', '#84dcc4'] },
  { id: 'steam', emoji: '🕹️', label: 'В Steam!', colors: ['#5ec8ff', '#7c6cff'] },
  { id: 'bug', emoji: '🐛', label: 'Нашёл баг', colors: ['#3ddc84', '#1fa2ff'] },
  { id: 'fire', emoji: '🔥', label: 'Огонь', colors: ['#ff2e63', '#ff8a3d'] },
  { id: 'deadline', emoji: '☕', label: 'Дедлайн', colors: ['#b07a4f', '#ffb03b'] },
  { id: 'idea', emoji: '💡', label: 'Идея', colors: ['#ffd23f', '#ff8a3d'] },
  { id: 'wow', emoji: '🤯', label: 'Вау', colors: ['#c86bff', '#ff5ca8'] },
  { id: 'thanks', emoji: '🙏', label: 'Спасибо', colors: ['#5ec8ff', '#3ddc84'] },
  { id: 'ok', emoji: '👌', label: 'Принято', colors: ['#7c6cff', '#5ec8ff'] },
  { id: 'party', emoji: '🎉', label: 'Ура', colors: ['#ff5ca8', '#ffd23f'] },
  { id: 'love', emoji: '💜', label: 'Обожаю', colors: ['#c86bff', '#ff2e63'] }
];

export function stickerById(id) {
  return chatStickers.find(sticker => sticker.id === id) || null;
}

// Reactions as the viewer sees them: counts per emoji, and which one is theirs.
export function reactionSummary(reactions, meId) {
  const counts = {};
  for (const emoji of Object.values(reactions || {})) if (chatReactions.includes(emoji)) counts[emoji] = (counts[emoji] || 0) + 1;
  return { counts, mine: (reactions || {})[meId] || '' };
}

// One's own message can be changed for an hour after it was sent; after that the menu has no «Изменить» and
// the server refuses. Only words are changed: a sticker, a voice message or a picture without words stay as sent.
export const MESSAGE_EDIT_MS = 60 * 60 * 1000;

export function canEditMessage(message, now = Date.now(), windowMs = MESSAGE_EDIT_MS) {
  return Boolean(message && message.text && !message.sticker && !message.voice && now - (Number(message.createdAt) || 0) < windowMs);
}
