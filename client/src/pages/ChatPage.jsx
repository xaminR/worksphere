import React, { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { Send, Paperclip, Lock, Globe, Reply, ArrowLeft } from 'lucide-react';
import api from '../api/client';
import { useAuthStore } from '../store/useAuthStore';

export default function ChatPage() {
  const { user } = useAuthStore();
  const [channels, setChannels] = useState([]);
  const [activeChannel, setActiveChannel] = useState(null);
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [file, setFile] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const socketRef = useRef(null);
  const endRef = useRef(null);

  useEffect(() => {
    const token = localStorage.getItem('ws_access_token');
    const socket = io('/', { auth: { token } });
    socketRef.current = socket;

    socket.on('chat:message', (msg) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    api.get('/channels').then((res) => {
      const list = res.data.channels || [];
      setChannels(list);
      if (list.length) selectChannel(list[0], false);
    });
  }, []);

  const selectChannel = async (ch, openOnMobile = true) => {
    if (activeChannel) {
      socketRef.current?.emit('channel:leave', activeChannel.id);
    }
    setActiveChannel(ch);
    if (openOnMobile) setMobileShowChat(true);
    socketRef.current?.emit('channel:join', ch.id);
    const { data } = await api.get(`/channels/${ch.id}/messages`);
    setMessages(data.messages || []);
    setChannels((prev) => prev.map((c) => (c.id === ch.id ? { ...c, unread_count: 0 } : c)));
  };

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async (e) => {
    e.preventDefault();
    if (!activeChannel || (!text.trim() && !file)) return;
    const fd = new FormData();
    fd.append('content', text);
    if (replyTo) fd.append('reply_to_id', replyTo.id);
    if (file) fd.append('attachment', file);

    await api.post(`/channels/${activeChannel.id}/messages`, fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    setText('');
    setFile(null);
    setReplyTo(null);
  };

  return (
    <div className="flex h-[calc(100vh-8rem)] w-full max-w-full overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
      {/* Channels Sidebar */}
      <div className={`${mobileShowChat ? 'hidden md:flex' : 'flex'} w-full md:w-72 shrink-0 flex-col border-r border-stone-200 bg-stone-50`}>
        <div className="border-b border-stone-200 px-4 py-3">
          <h2 className="text-sm font-bold text-stone-900">Project Channels</h2>
          <p className="text-[11px] text-stone-500">Internal & Client spaces are isolated</p>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {channels.map((ch) => (
            <button
              key={ch.id}
              onClick={() => selectChannel(ch, true)}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs transition-all ${
                activeChannel?.id === ch.id
                  ? 'bg-gradient-to-r from-amber-500 to-yellow-500 text-obsidian-950 font-semibold shadow-sm'
                  : 'text-stone-700 hover:bg-amber-50'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                {ch.channel_type === 'internal' ? <Lock size={14} className="shrink-0" /> : <Globe size={14} className="shrink-0" />}
                <div className="min-w-0">
                  <p className="truncate font-semibold">{ch.project_name}</p>
                  <p className={`text-[10px] ${activeChannel?.id === ch.id ? 'text-obsidian-900' : 'text-stone-500'}`}>
                    {ch.channel_type === 'internal' ? 'Internal Team Only' : 'Client Visible'}
                  </p>
                </div>
              </div>
              {ch.unread_count > 0 && (
                <span className="shrink-0 rounded-full bg-obsidian-950 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                  {ch.unread_count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Chat Area */}
      <div className={`${mobileShowChat ? 'flex' : 'hidden md:flex'} min-w-0 flex-1 flex-col`}>
        {activeChannel ? (
          <>
            <div className="flex items-center gap-2 border-b border-stone-200 px-4 py-3">
              <button
                onClick={() => setMobileShowChat(false)}
                className="rounded-lg p-1.5 text-stone-600 hover:bg-amber-50 md:hidden"
                aria-label="Back to channels"
              >
                <ArrowLeft size={18} />
              </button>
              <div className="min-w-0">
                <h3 className="truncate text-sm font-bold text-stone-900">{activeChannel.name}</h3>
                <p className="truncate text-xs text-stone-500">
                  {activeChannel.channel_type === 'internal'
                    ? 'Confidential internal team discussion'
                    : 'Shared client communication channel'}
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-[#faf8f5]">
              {messages.map((m) => {
                const isMine = m.sender_id === user?.id;
                return (
                  <div key={m.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[85%] sm:max-w-lg rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
                        isMine
                          ? 'bg-obsidian-950 text-amber-50 border border-amber-500/30'
                          : 'bg-white border border-stone-200 text-stone-900'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between gap-4 text-[11px]">
                        <span className={`font-bold ${isMine ? 'text-amber-300' : 'text-amber-800'}`}>{m.sender_name}</span>
                        <span className={isMine ? 'text-stone-300' : 'text-stone-600'}>{m.created_at}</span>
                      </div>
                      {m.reply_content && (
                        <div className="mb-1.5 rounded-lg bg-black/10 px-2.5 py-1 text-xs italic">
                          Replying to {m.reply_sender_name}: {m.reply_content}
                        </div>
                      )}
                      <p className="whitespace-pre-wrap break-words">{m.content}</p>
                      {m.attachments?.map((att) => (
                        <a key={att.id} href={att.file_url} target="_blank" rel="noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-xs underline text-amber-400">
                          <Paperclip size={12} /> {att.file_name}
                        </a>
                      ))}
                    </div>
                    <button
                      onClick={() => setReplyTo(m)}
                      className="mt-1 flex items-center gap-1 text-[11px] font-medium text-stone-600 hover:text-amber-800"
                    >
                      <Reply size={11} /> Reply
                    </button>
                  </div>
                );
              })}
              <div ref={endRef} />
            </div>

            <form onSubmit={sendMessage} className="border-t border-stone-200 bg-white p-3">
              {replyTo && (
                <div className="mb-2 flex items-center justify-between rounded-lg bg-amber-50 px-3 py-1 text-xs text-stone-700">
                  <span className="truncate">Replying to <strong>{replyTo.sender_name}</strong>: {replyTo.content.slice(0, 60)}</span>
                  <button type="button" onClick={() => setReplyTo(null)} className="ml-2 shrink-0 text-rose-600">Cancel</button>
                </div>
              )}
              {file && (
                <div className="mb-2 flex items-center justify-between rounded-lg bg-amber-50 px-3 py-1 text-xs text-amber-800">
                  <span className="truncate">Attachment: {file.name}</span>
                  <button type="button" onClick={() => setFile(null)} className="ml-2 shrink-0 text-rose-600">Remove</button>
                </div>
              )}
              <div className="flex items-center gap-2">
                <label className="shrink-0 cursor-pointer rounded-xl p-2 text-stone-500 hover:bg-amber-50 hover:text-amber-700">
                  <Paperclip size={18} />
                  <input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} className="hidden" />
                </label>
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Type a message..."
                  className="input flex-1"
                />
                <button type="submit" className="btn-primary shrink-0 px-3 sm:px-4">
                  <Send size={16} /> <span className="hidden sm:inline">Send</span>
                </button>
              </div>
            </form>
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center text-sm text-stone-500">
            Select a project channel to start chatting.
          </div>
        )}
      </div>
    </div>
  );
}
