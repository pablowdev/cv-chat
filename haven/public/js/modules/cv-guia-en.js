// CV Chat: la Guía del club en ingles, para quien tiene el chat en ingles (es lo primero que ve una cuenta nueva). La Guía son
// los mensajes de #bienvenida y #monedas (cv-club.js): aca va la traduccion de cada uno, por su numero. Vale mientras el
// mensaje diga lo mismo que cuando se tradujo (la huella): si alguien lo edita, se vuelve a ver en castellano hasta ponerlo
// al dia aca. La huella nueva la da huella(texto). Lo baja cv-club.js, solo en ingles, al abrir la Guía.

export const huella = (texto) => {
  const s = String(texto || '').replace(/\r\n/g, '\n').trim();
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return s.length + '-' + h.toString(36);
};

export const TEXTOS = {
  // #bienvenida
  970558: { huella: '706-1k72jpn', texto: `👋 **Welcome to CV Chat, Círculo Vicioso's official chat!**

The whole Discord community is here, with every message since 2020. You can read and write in the channels, whether you have Discord or not.

**Were you on Discord?** Link your account in one click:
👉 https://chat.circulovicioso.club/puente/vincular
• You get your whole message history back, with your name and your photo.
• What you write here shows up on Discord as you, verified.
• You also see the channels of your roles.

**New here?** Confirm your email and you can start writing. Introduce yourself in #cosas!

✨ Tap your photo to see **Your story** and your medals, **customize your profile** (name color and banner) and **invite people**.` },

  // #monedas
  1668838: { huella: '5807-estbqu', texto: `**🪙 The club economy**

CV Chat has a single currency for everything: **CV Coins**. You earn them by taking part and you can spend them anywhere in the club. Your balance is the same one in the chat, the forum, CV Hotel and Capa 2: what you earn in one place you can use in another. You can see it in the pill with your balance, next to the bell; tap it to see your activity.

CV Coins can't be bought or exchanged for money: you only earn them by taking part. There are daily limits, so it's fair for everyone.

**The parts**
• **The chat**: where you earn the most, by chatting and coming in often.
• **The games**: Truco, Pool, Chess, Curveball, GlobalSiege, CV Strike and Hanzi Quest, and the weekend tournament.
• **CV Hotel**: your Javo (your character), your room and your furni, including the pieces the community makes.
• **Capa 2**: the city, with jobs, cars and properties.
• **The forum**: the topics, the debates, their replies and the articles.
• **The Marketplace**: to buy and sell among the people of the club.
• **CV Club**: the subscription that gives your profile some style.

**How to earn them**
• **Welcome**: 100 when you confirm your email.
• **First steps**: making your Javo, your first message in a channel, your first game against someone, putting 3 pieces of furni in your room and your first topic in the forum (15 to 20 each).
• **Chatting**: 10 for each active day (one message, one game or 10 minutes in CV Chat is enough) and 30 more for every 7 days in a row. Each week you also get up to 120 for the days you wrote, 5 for each person who reacted to your messages (up to 10), and the 3 people who took part the most get 150, 100 and 50.
• **Playing against other people** (Truco, Pool, Chess, Curveball and GlobalSiege): for playing, and more for winning. Beating someone better pays more. Against the computer, a little.
• **The weekend tournament** (Saturday and Sunday, whenever you like, until Sunday at 23:00, Argentina time; one week Truco and the next one Pool): the winner is whoever beats the other players the most times. Signing up costs 20, which go to the pot (minus 15%). First place gets 100 plus the pot; second, 50, and third, 25.
• **Each game's prizes**: in **CV Strike**, 150, 100 and 50 for the 3 players with the most kills of the week. In **Hanzi Quest**, 100, 60 and 30 for the top 3 of the week, 5 for the day's missions, 20 for every 7 days in a row, and 200, 300 or 500 when you master HSK 1, 2 or 3. In **Curveball**, 100 for being first in the ranking (once a month).
• **In CV Hotel and in Capa 2**: spending time in the hotel, working in the city (taxi, delivery, bus, races) and with the income from your businesses.
• **Making furni for CV Hotel**: you design a piece in the hotel's editor and propose it. If the team approves it, you get 150 (75 if it's a painting, a poster or a rug), it goes into the catalog with your name, and every time someone buys it you get a share, usually half the price. Accounts with 2 weeks and 50 messages can propose.
• **Writing in the forum**: 10 for each new topic (up to 2 a day) and 3 for each reply (up to 5 a day), and 5 for each person who replies to you or likes your topic. Topics count with 200 characters or a photo, and replies with 80. If a moderator pins your topic, 50. It's paid the next day.
• **Forum articles**: a long and useful article (2000 characters or more) can get 300, 500 or 1000, the biggest prize in the club. An administrator reviews it and approves it.
• **Using the Marketplace**: your first listing gives you 15 and each new listing with a photo, 10 (up to 3 a week). When a sale is confirmed, 20 for the seller and 10 for the buyer, and 5 for each one who leaves a review, good or bad. Sales are paid after 7 days, and you can earn up to 100 a month in the Marketplace.
• **Inviting friends**: 50 when they confirm their account, 150 more if they use CV Chat on 3 days in their first 2 weeks and 100 more if they keep coming.

**What they're for**
• Furni and paint for your CV Hotel room, including the pieces the people of the club design.
• Everything in Capa 2: cars, the workshop, houses and businesses.
• CV Club (200 every 30 days) or, if you don't have it, just **the color of your name for 7 days** (40).
• **Gifts**: a month of CV Club (200) or 7 days of color (40) for someone else in the club, from the pill.
• **Emojis and stickers for the whole club**: an emoji costs 50 and a sticker 75, and everyone can use them right away. You add them with "+ Add" in the emoji panel or with "Turn into a sticker" on a photo (with an account that is at least 5 days old).
• **Featuring your Marketplace listing**: 30 for 7 days, and it shows first in the list.
• **The weekend tournament**: 20 to sign up (if you leave before playing your first game, or it isn't played, you get them back).
• **The club Goals**: when one is open, everyone puts in CV Coins to unlock something for everybody (for now, special tournaments). If it isn't reached, everyone gets theirs back.

**✨ CV Club**
It costs 200 CV Coins every 30 days. It includes a color, a gradient and a font for your name; a theme and a banner for your profile; another shape for your photo, and the ✨ CV Club badge.

You pay for it from the pill or from "Edit profile", and it renews by itself if you have enough (you can turn the renewal off). If it expires, your style is kept and comes back when you renew it.

**📊 The economy, in plain sight**
Tap the pill and at the very top you'll find **The club economy, live**: how many CV Coins there are, where they come from, what they are spent on and the club Goals. On the 1st of each month the summary is posted in #que-paso.

It's looked after by an **automatic regulator**, with a fixed and public rule: if for 4 weeks many more CV Coins are created than spent, it lowers a little what you earn in the part that creates the most (10% at a time, never below 60%), and raises it again when things balance out. It doesn't touch prices or balances.` },
};

// El mensaje como se muestra en la Guía: con su texto en ingles si esta al dia; si no, como viene
export const enIngles = (m) => {
  const t = m && TEXTOS[m.id];
  return t && t.huella === huella(m.content) ? { ...m, content: t.texto } : m;
};
