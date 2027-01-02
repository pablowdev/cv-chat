// Los terminos del club (custom_tos: los que el dueño edita en Admin, y que estan en deploy/terminos-cv-chat.txt) en ingles, para
// quien crea la cuenta en ingles, en el chat o en la entrada de un juego. Esta traduccion vale mientras los de castellano sean
// los mismos que se tradujeron (HUELLA): si se cambian, se vuelven a mostrar los de castellano, hasta que se traduzcan de nuevo.
'use strict';
const { createHash } = require('node:crypto');
const HUELLA = 'a00480cc3c55';
const TEXTO = `CV CHAT TERMS AND CONDITIONS
Last updated: November 15, 2026. This is a translation: if anything differs, the Spanish version applies.

CV Chat is the chat of Círculo Vicioso Club (circulovicioso.club). The same account works for the chat, the website and the forum. By creating an account or using CV Chat you accept these terms. If you do not agree, do not use the service.

1. Age
CV Chat is only for people aged 18 or over. By creating your account you declare that you are 18 or older. If we learn that an account belongs to a minor, we delete it.

2. Your account
You are responsible for your account and for what is done with it. Look after your password and your email, and do not give your account to anyone. We recommend turning on two-step verification. Do not impersonate anyone or create accounts to get around a suspension.

3. Living together
We want a place where people can speak freely, with humor and with respect. The following is not allowed:
- Sexual material involving minors, or sexualizing minors in any way. Zero tolerance: it is deleted, the account is banned forever and it is reported to the authorities.
- Nudity or pornography.
- Threats, harassment or stalking, inside or outside the club.
- Posting someone else's personal data without their permission (address, phone number, documents, private photos).
- Scams, spam, viruses, misleading links or trying to get into other people's accounts.
- Illegal content, or promoting crime or violence.
- Trying to break, overload or breach the service.
Each channel may also have its own rules.

4. What you post
What you write and upload is yours, and you are responsible for it. By posting it you give us permission to store it and show it in CV Chat (and, in the connected channels, on the club's Discord server) for as long as you do not delete it. Only upload things you have the right to share.

5. Private messages
Private messages are end-to-end encrypted: only the people in the conversation can read them. If someone sends you something that breaks these rules, you can report it.

6. Marketplace
Marketplace listings are between members. The club does not sell, buy, charge or guarantee anything: any agreement, payment or delivery is the responsibility of the people who make it. Be wary of anything that looks too good to be true, and do not pay strangers in advance.

7. CV Hotel
CV Hotel is a game inside CV Chat. Your Javo, your rooms and your furniture are part of your account. CV Coins and hotel furniture are not money and cannot be exchanged for money: buying, selling or trading them for cash or for things outside the game is not allowed. Trades are made only through the hotel's trading window. The club may adjust, remove or reset CV Coins and furniture, for example to fix errors or cheating. The rules for living together also apply in the hotel: in the room chat, in room names and descriptions, in notes and in furniture. If you propose a piece of furniture, it must be your own drawing or one you have the right to use; by sending it you give us permission to show it in the hotel and, if it is approved, for other members to use it and buy it.

8. Moderation
Administrators and moderators may delete content, and mute, suspend or ban accounts that do not respect these terms, without prior notice when it is serious. If you see something that breaks the rules, use "Report message" or write to an administrator.

9. Your data
How we store and use your data is in the privacy policy: https://circulovicioso.club/en/legal
You can delete your account whenever you want from the chat's settings, or ask us to do it by email.

10. The service
The club runs CV Chat for the love of it, not for profit. We do what we can for it to work well and be safe, but it is offered as is: it may have outages, errors or changes, and we do not guarantee that it is always available or that no information is lost. To the extent the law allows, the club is not liable for damages arising from the use of the service or for what members post.

11. Changes
We may change these terms. If the change is important, we announce it in the chat. If you keep using CV Chat after the announcement, you accept the new terms.

12. Applicable law
These terms are governed by the laws of the Argentine Republic.

13. Contact
For any question or complaint, write to circuloviciosomedia@gmail.com. Responsible: PabloW (pablowdev@gmail.com).

CV Chat uses open source software under the AGPL-3.0 license. The code is available at https://github.com/pablowdev/cv-chat`;

const huella = (t) => createHash('sha1').update(String(t || '').replace(/\r\n/g, '\n').trim()).digest('hex').slice(0, 12);
// Los terminos en castellano -> en ingles, o '' si esos no son los que se tradujeron
module.exports = (es) => (huella(es) === HUELLA ? TEXTO : '');
