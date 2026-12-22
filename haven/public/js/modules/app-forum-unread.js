// How many topics with news each forum has (src/forumUnread.js). Replies never
// count as new channel messages, which is why a forum needs a count of its
// own. Forums are read on the web forum; here the count tells "Mark all as
// read" which ones to mark (app-channel-context.js).

export default {

_setupForumUnread() {
  this.forumUnread = {};
  this._forumUnreadTimers = new Map();
  const isForum = (code) => !!this.channels?.find(c => c.code === code && c.is_forum);

  this.socket.on('channels-list', (chs) => {
    if (!Array.isArray(chs)) return;
    for (const ch of chs) {
      if (!ch.is_forum) continue;
      this.forumUnread[ch.code] = ch.forumUnread || 0;
    }
  });
  this.socket.on('forum-unread', (data) => {
    if (!data || typeof data.channelCode !== 'string') return;
    this.forumUnread[data.channelCode] = Number(data.count) || 0;
  });
  // Someone else replied, or started a topic: ask for a fresh count.
  // With something already unread, more activity cannot change that, so no
  // recount: on a busy server this is most of the replies.
  this.socket.on('thread-updated', (data) => {
    if (!data || !isForum(data.channelCode)) return;
    if (data.thread && this.user && data.thread.senderId === this.user.id) return;
    if ((this.forumUnread[data.channelCode] || 0) > 0) return;
    this._requestForumUnread(data.channelCode, true);
  });
  this.socket.on('new-message', (data) => {
    if (!data || !isForum(data.channelCode) || !data.message) return;
    if (this.user && data.message.user_id === this.user.id) return;
    if ((this.forumUnread[data.channelCode] || 0) > 0) return;
    this._requestForumUnread(data.channelCode, true);
  });
  // Read somewhere: a whole forum, or a topic on the web forum.
  this.socket.on('forum-read', (data) => data && this._requestForumUnread(data.channelCode));
  this.socket.on('thread-read', (data) => data && this._requestForumUnread(data.channelCode));
},

// Many people get the same reply at the same moment, so their recounts are
// spread over a couple of seconds instead of arriving together.
_requestForumUnread(code, spread = false) {
  if (!code || !this.socket) return;
  clearTimeout(this._forumUnreadTimers.get(code));
  const delay = spread ? 800 + Math.random() * 2000 : 300;
  this._forumUnreadTimers.set(code, setTimeout(() => {
    this._forumUnreadTimers.delete(code);
    this.socket.emit('get-forum-unread', { code });
  }, delay));
},

};
