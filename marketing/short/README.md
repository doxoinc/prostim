# dotop: a vertical short (TikTok, Shorts, Reels)

1080 × 1920, 60 fps, 49 seconds, Russian narrator. The hero is the white dot of the logo: a game nobody sees, the feed,
a game that stands up from the phone's glass, a bug sent with one tap, the AI that fixes it on the phone, the update on
everybody's screens, a reward for the one who helped, the way round and up — and the logo.

Everything on the screen is made by code: Three.js models, camera and light, no stock footage. Each frame is the average
of many passes in which the clock, the lens and the lamp move a little; that gives motion blur, depth of field and soft
shadows without the usual real-time tricks.

| File | What it does |
| --- | --- |
| `timeline.js`, `beats.js` | the script, the words' times, and the moments everything moves on |
| `world.js`, `models.js`, `kit.js` | the studio (renderer, light, materials), the models, shared parts and captions |
| `act1.js` … `act4.js` | the scenes; `main.js` melts one into the next |
| `lines.js` | headlines; they stay in the top third, clear of the TikTok buttons |
| `capture.mjs` | films the real site's screens on a local server with a demo in it |
| `voice.mjs` | cuts the narrator's take between phrases and adds pauses |
| `synth.mjs`, `sfx.mjs`, `mix.mjs` | the synthesized sound (no music, no bells) and the mix at −14 LUFS |
| `still.mjs`, `render.mjs` | single frames and the whole film |

```sh
ln -s ../promo/node_modules node_modules     # three and puppeteer-core come from the promo
node capture.mjs                             # needs an empty local dotop, see the head of the file
node voice.mjs && node sfx.mjs && node mix.mjs
node still.mjs 1.2,15.4,30 12                # out/stills.jpg
node render.mjs                              # out/dotop-short.mp4, and dotop-short-post.mp4 to upload
```

`assets/`, `voice/` and `out/` are not in git. `voice/` holds the take (`take.mp3`) and its words' times (`words.txt`,
`start end word|…`), both from ElevenLabs; without them the film runs on the draft times in `timeline.js`.
`assets/cover-game.jpg` and `assets/bug-game.jpg` are pictures of the short's own game: `window.renderCover('cover')` and
`window.renderCover('broken')` on `short.html`.

Следующий ролик, 30 секунд, с подробными сценами из Blender, лежит в [../spot](../spot/README.md).
